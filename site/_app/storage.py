# -*- coding: utf-8 -*-
"""Bewaren van spelstanden en ranglijsten in gewone JSON-bestanden.

Waarom bestanden en geen database? Op gedeelde hosting start de webserver voor
ieder verzoek een nieuw Python-proces (CGI). Kleine JSON-bestanden hebben dan
niets extra's nodig.

Twee dingen zijn hier belangrijk:

* **Nooit twee tegelijk.** Twee verzoeken voor hetzelfde spel mogen niet
  allebei doorgaan; anders zou je met twee snelle klikken een extra kaart
  kunnen zien. Dat regelen we met *versienummers*: wie versie 8 wil opslaan,
  moet eerst het bestandje ``<naam>.r8`` aanmaken. Het besturingssysteem laat
  dat maar bij een proces lukken. De ander krijgt te horen dat hij te laat
  was (``Conflict``) en er verandert niets. Dit werkt ook op netwerkschijven,
  waar een gewoon slot (flock) niet te vertrouwen is.
* **Geheime map.** Alles komt in een submap met een willekeurige naam, zodat
  de bestanden ook bij een verkeerd ingestelde webserver niet te raden zijn.
"""
import errno
import hashlib
import json
import os
import secrets
import time

SECRET_PREFIX = "s-"
VAR_MARKER = "jelster-var"          # staat in _var/index.html; zie check.js
STALE_CLAIM_SECONDS = 60            # zo oud is een claim van een omgevallen proces
CLEANUP_EVERY_SECONDS = 600
TOKEN_CHARS = "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789-_"

_HTACCESS_DENY = (
    "# Niemand mag deze map via de browser lezen.\n"
    "<IfModule mod_authz_core.c>\n    Require all denied\n</IfModule>\n"
    "<IfModule !mod_authz_core.c>\n    Order allow,deny\n    Deny from all\n</IfModule>\n"
)


class StorageError(Exception):
    """De schijf werkt niet mee (geen rechten, vol, beschadigd bestand)."""


class Conflict(Exception):
    """Een ander verzoek was ons voor; er is niets opgeslagen."""


def _mkdir(path):
    try:
        os.makedirs(path, 0o700)
    except OSError as exc:
        if exc.errno != errno.EEXIST:
            raise


def _write_if_missing(path, content):
    try:
        with open(path, "x", encoding="utf-8") as handle:
            handle.write(content)
    except OSError:
        pass


def _remove(path):
    try:
        os.remove(path)
    except OSError:
        pass


def _secret_dirs(var_dir):
    return sorted(
        name for name in os.listdir(var_dir)
        if name.startswith(SECRET_PREFIX) and os.path.isdir(os.path.join(var_dir, name))
    )


def secret_root(var_dir):
    """Geef de geheime werkmap terug (en maak hem de eerste keer aan)."""
    _mkdir(var_dir)
    found = _secret_dirs(var_dir)
    if found:
        return os.path.join(var_dir, found[0])

    _write_if_missing(os.path.join(var_dir, ".htaccess"), _HTACCESS_DENY)
    # index.html voorkomt een mappenlijst als .htaccess niet werkt. De tekst
    # erin gebruikt check.html om te zien of de map echt is afgeschermd.
    _write_if_missing(os.path.join(var_dir, "index.html"), VAR_MARKER + "\n")

    # Allereerste verzoek: zorg dat twee bezoekers die tegelijk komen niet elk
    # een eigen map maken. Wie de hulpmap ".init" mag aanmaken is aan de beurt;
    # de rest wacht even en gebruikt daarna de map die er dan staat.
    mutex = os.path.join(var_dir, ".init")
    owner = False
    deadline = time.time() + 3
    while True:
        try:
            os.mkdir(mutex)
            owner = True
            break
        except OSError as exc:
            if exc.errno != errno.EEXIST or time.time() > deadline:
                break
        found = _secret_dirs(var_dir)
        if found:
            return os.path.join(var_dir, found[0])
        time.sleep(0.02)
    try:
        found = _secret_dirs(var_dir)
        if not found:
            _mkdir(os.path.join(var_dir, SECRET_PREFIX + secrets.token_hex(16)))
            found = _secret_dirs(var_dir)
        return os.path.join(var_dir, found[0])
    finally:
        if owner:
            try:
                os.rmdir(mutex)
            except OSError:
                pass


class Doc(object):
    """Een JSON-bestand met een versienummer.

    ``data`` is de inhoud, ``rev`` het versienummer (0 = bestaat nog niet).
    Gebruik: ``doc = Doc(pad).load()``, ``doc.data`` aanpassen, ``doc.save()``.
    """

    def __init__(self, path):
        self.path = path
        self.data = None
        self.rev = 0
        self.exists = False

    # -- lezen ------------------------------------------------------------

    def load(self):
        try:
            with open(self.path, "r", encoding="utf-8") as handle:
                text = handle.read()
        except OSError as exc:
            if exc.errno == errno.ENOENT:
                self.data, self.rev, self.exists = None, 0, False
                return self
            raise StorageError("lezen mislukt: %s" % exc.strerror)
        try:
            wrapper = json.loads(text)
            self.rev = int(wrapper["r"])
            self.data = wrapper["d"]
        except (ValueError, KeyError, TypeError, RecursionError):
            raise StorageError("bestand is beschadigd: %s" % os.path.basename(self.path))
        self.exists = True
        return self

    # -- schrijven --------------------------------------------------------

    def _claim_path(self, rev):
        return "%s.r%d" % (self.path, rev)

    def _disk_rev(self):
        try:
            return Doc(self.path).load().rev
        except StorageError:
            return -1

    def _owner_of(self, rev):
        try:
            with open(self._claim_path(rev), "r", encoding="utf-8") as handle:
                return handle.read(64)
        except OSError:
            return None

    def _claim(self, rev, owner):
        """Leg versie ``rev`` vast. Lukt maar bij een proces tegelijk."""
        path = self._claim_path(rev)
        for attempt in (0, 1):
            try:
                fd = os.open(path, os.O_CREAT | os.O_EXCL | os.O_WRONLY, 0o600)
            except OSError as exc:
                if exc.errno != errno.EEXIST:
                    raise StorageError("schrijven mislukt: %s" % exc.strerror)
            else:
                try:
                    os.write(fd, owner.encode("ascii"))
                finally:
                    os.close(fd)
                return True
            if attempt:
                return False
            # De claim bestaat al. Is hij oud terwijl die versie er nooit is
            # gekomen? Dan is dat proces omgevallen en ruimen we de claim op.
            # Hernoemen lukt maar een proces, dus ook dit gebeurt niet dubbel.
            try:
                age = time.time() - os.path.getmtime(path)
            except OSError:
                continue
            if age < STALE_CLAIM_SECONDS or self._disk_rev() >= rev:
                return False
            trash = "%s.oud-%s" % (path, secrets.token_hex(4))
            try:
                os.rename(path, trash)
            except OSError:
                return False
            _remove(trash)
        return False

    def save(self):
        """Sla ``data`` op als de volgende versie.

        Geeft :class:`Conflict` als een ander verzoek ons voor was. Er is dan
        niets veranderd; lees opnieuw als je het nog eens wilt proberen.
        """
        new_rev = self.rev + 1
        owner = secrets.token_hex(8)
        claim = self._claim_path(new_rev)
        if not self._claim(new_rev, owner):
            raise Conflict()
        # Wij hebben de claim. Controleer dat het bestand nog de versie is die
        # wij gelezen hebben (een heel traag verzoek kan achterlopen).
        if self._disk_rev() != self.rev:
            _remove(claim)
            raise Conflict()
        text = json.dumps({"r": new_rev, "d": self.data}, ensure_ascii=False, separators=(",", ":"))
        tmp = "%s.%s.tmp" % (self.path, secrets.token_hex(6))
        try:
            with open(tmp, "w", encoding="utf-8") as handle:
                handle.write(text)
                handle.flush()
            if self._owner_of(new_rev) != owner:
                # Onze claim is als "omgevallen" opgeruimd: te lang onderweg.
                _remove(tmp)
                raise Conflict()
            os.replace(tmp, self.path)
        except OSError as exc:
            _remove(tmp)
            _remove(claim)
            raise StorageError("schrijven mislukt: %s" % exc.strerror)
        if self.rev > 0:
            _remove(self._claim_path(self.rev))
        self.rev = new_rev
        self.exists = True


class Store(object):
    """Toegang tot de bestanden van alle spelletjes."""

    def __init__(self, var_dir):
        try:
            self.root = secret_root(var_dir)
            self.games_dir = os.path.join(self.root, "games")
            self.rate_dir = os.path.join(self.root, "rate")
            _mkdir(self.games_dir)
            _mkdir(self.rate_dir)
        except OSError as exc:
            raise StorageError("kan de opslagmap niet gebruiken: %s" % exc.strerror)
        self._salt = None

    # -- geheim van deze installatie ---------------------------------------

    def salt(self):
        """Een willekeurige tekst die alleen deze installatie kent."""
        if self._salt is None:
            path = os.path.join(self.root, "salt")
            _write_if_missing(path, secrets.token_hex(16))
            try:
                with open(path, encoding="utf-8") as handle:
                    self._salt = handle.read().strip() or "x"
            except OSError:
                self._salt = "x"
        return self._salt

    # -- spellen ----------------------------------------------------------

    @staticmethod
    def new_token():
        """Een onraadbaar kaartje waarmee de browser zijn spel aanwijst."""
        return secrets.token_urlsafe(24)

    def game_path(self, token):
        if not isinstance(token, str) or not (16 <= len(token) <= 64):
            return None
        if not all(ch in TOKEN_CHARS for ch in token):
            return None
        # De bestandsnaam is een hash van het kaartje. Wie de bestandsnaam
        # kent, kent daarmee het kaartje nog niet.
        digest = hashlib.sha256(token.encode("ascii")).hexdigest()[:40]
        return os.path.join(self.games_dir, digest + ".json")

    def game_id(self, token):
        """Korte kenmerk van een spel (voor de ranglijst, niet geheim)."""
        return hashlib.sha256(("id|" + token).encode("ascii")).hexdigest()[:16]

    def game(self, token):
        """Het spel bij dit kaartje, of ``None`` als het kaartje niet deugt.

        Een onbekend kaartje maakt geen bestanden aan.
        """
        path = self.game_path(token)
        if path is None:
            return None
        return Doc(path).load()

    # -- ranglijsten ------------------------------------------------------

    def scores_path(self, spel):
        return os.path.join(self.root, "scores-%s.json" % spel)

    def scores(self, spel):
        """De ranglijsten van een spel. Een beschadigd bestand wordt apart
        gezet (zodat het nog te redden is) en we beginnen met een lege lijst."""
        path = self.scores_path(spel)
        try:
            doc = Doc(path).load()
        except StorageError:
            aside = "%s.kapot-%d" % (path, int(time.time()))
            try:
                os.rename(path, aside)
            except OSError:
                raise StorageError("ranglijst is beschadigd en kan niet apart gezet worden")
            doc = Doc(path).load()
        if not isinstance(doc.data, dict):
            doc.data = {}
        return doc

    def update_scores(self, spel, change, attempts=25):
        """Pas de ranglijsten aan met ``change(data)`` en bewaar ze.

        Zit een ander verzoek ons net voor, dan lezen we opnieuw en proberen
        het nog eens. Zo raakt er geen score kwijt als twee spelers tegelijk
        klaar zijn.
        """
        for attempt in range(attempts):
            doc = self.scores(spel)
            result = change(doc.data)
            try:
                doc.save()
                return result
            except Conflict:
                time.sleep(0.01 * (attempt + 1))
        raise StorageError("de ranglijst is te druk bezet")

    # -- werkt de schijf? ---------------------------------------------------

    def probe(self):
        """Voor de installatiecontrole: kunnen we schrijven, en lukt het
        'maar een tegelijk' echt? Geeft ``(schrijven, een_tegelijk)`` terug."""
        path = os.path.join(self.games_dir, "proef-%s.json" % secrets.token_hex(8))
        doc = Doc(path)
        doc.data = {"t": 1}
        writable = exclusive = False
        try:
            doc.save()
            writable = Doc(path).load().data == {"t": 1}
            second = Doc(path)
            second.rev = 0          # doet alsof hij niets gelezen heeft
            second.data = {"t": 2}
            try:
                second.save()
            except Conflict:
                exclusive = True
        except (StorageError, OSError):
            pass
        for name in (path, path + ".r1", path + ".r2"):
            _remove(name)
        return writable, exclusive

    # -- opruimen ---------------------------------------------------------

    def cleanup_due(self, now=None):
        """Is het tijd om op te ruimen? (Hooguit eens per tien minuten.)"""
        now = time.time() if now is None else now
        stamp = os.path.join(self.root, "opgeruimd")
        try:
            if abs(now - os.path.getmtime(stamp)) < CLEANUP_EVERY_SECONDS:
                return False
        except OSError:
            pass
        try:
            with open(stamp, "w", encoding="utf-8") as handle:
                handle.write("")
            os.utime(stamp, (now, now))
        except OSError:
            pass
        return True

    def cleanup(self, max_age_seconds, now=None):
        """Gooi oude spellen, losse claims en verlopen tellers weg."""
        now = time.time() if now is None else now
        removed = 0
        for folder, age in ((self.games_dir, max_age_seconds), (self.rate_dir, 3600)):
            try:
                entries = list(os.scandir(folder))
            except OSError:
                continue
            alive = set()
            old = []
            for entry in entries:
                try:
                    is_old = now - entry.stat().st_mtime > age
                except OSError:
                    continue
                if is_old:
                    old.append(entry)
                elif entry.name.endswith(".json"):
                    alive.add(entry.name)
            for entry in old:
                # Een claim (naam.json.r12) hoort bij een spel; laat hem staan
                # zolang dat spel zelf nog leeft.
                base = entry.name.split(".json")[0] + ".json"
                is_claim = entry.name != base and not entry.name.endswith(".tmp") \
                    and ".oud-" not in entry.name
                if is_claim and base in alive:
                    continue
                try:
                    os.remove(entry.path)
                    removed += 1
                except OSError:
                    pass
        return removed

    # -- rem per bezoeker -------------------------------------------------

    def _visitor_key(self, address):
        """Een hash van het netwerkadres; het adres zelf wordt nergens bewaard.

        Bij IPv6 heeft een aansluiting miljarden adressen; daarom telt alleen
        het eerste deel (het /64-blok) mee.
        """
        address = (address or "?").strip().lower()
        if ":" in address and "." not in address:
            address = ":".join(address.split("%")[0].split(":")[:4])
        data = (self.salt() + "|" + address).encode("utf-8", "replace")
        return hashlib.sha256(data).hexdigest()[:24]

    def allow(self, address, bucket, limit, window_seconds, now=None):
        """Mag deze bezoeker dit nog doen? Telt per tijdvak.

        Dit is een rem, geen boekhouding: bij twijfel (schijffout, twee
        verzoeken precies tegelijk) laten we de speler gewoon door.
        """
        now = time.time() if now is None else now
        path = os.path.join(self.rate_dir, self._visitor_key(address) + ".json")
        window = int(now // window_seconds)
        try:
            data = {}
            try:
                with open(path, "r", encoding="utf-8") as handle:
                    data = json.load(handle)
            except (OSError, ValueError):
                data = {}
            if not isinstance(data, dict) or data.get("w") != window:
                data = {"w": window}
            count = int(data.get(bucket, 0)) + 1
            data[bucket] = count
            tmp = "%s.%s.tmp" % (path, secrets.token_hex(4))
            with open(tmp, "w", encoding="utf-8") as handle:
                json.dump(data, handle)
            os.replace(tmp, path)
            return count <= limit
        except (OSError, ValueError, TypeError):
            return True
