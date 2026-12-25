# -*- coding: utf-8 -*-
"""Bewaren van spelstand en scores in gewone JSON-bestanden.

Waarom bestanden en geen database? Op gedeelde hosting start de webserver voor
ieder verzoek een nieuw Python-proces (CGI). Kleine JSON-bestanden met een
slot erop zijn dan het eenvoudigst en hebben niets extra's nodig.

Twee dingen zijn hier belangrijk:

* **Slot (lock)**: twee verzoeken tegelijk voor hetzelfde spel mogen elkaar
  niet in de weg zitten. Anders zou je met twee snelle klikken tegelijk een
  extra kaart kunnen zien.
* **Geheime map**: alles komt in een submap met een willekeurige naam, zodat
  de bestanden ook bij een verkeerd ingestelde webserver niet te raden zijn.
"""
import errno
import hashlib
import json
import os
import secrets
import time

try:
    import fcntl
except ImportError:  # Windows (alleen bij lokaal uitproberen)
    fcntl = None

SECRET_PREFIX = "s-"
LOCK_WAIT_SECONDS = 10
LOCK_STALE_SECONDS = 30
_HTACCESS_DENY = (
    "# Niemand mag deze map via de browser lezen.\n"
    "<IfModule mod_authz_core.c>\n    Require all denied\n</IfModule>\n"
    "<IfModule !mod_authz_core.c>\n    Order allow,deny\n    Deny from all\n</IfModule>\n"
)


class StorageError(Exception):
    pass


def _mkdir(path):
    try:
        os.makedirs(path, 0o700)
    except OSError as exc:
        if exc.errno != errno.EEXIST:
            raise


def _write_if_missing(path, content):
    if os.path.exists(path):
        return
    try:
        with open(path, "x") as handle:
            handle.write(content)
    except OSError:
        pass


def secret_root(var_dir):
    """Geef de geheime werkmap terug (en maak hem de eerste keer aan)."""
    _mkdir(var_dir)
    _write_if_missing(os.path.join(var_dir, ".htaccess"), _HTACCESS_DENY)
    # Een leeg index.html voorkomt een mappenlijst als .htaccess niet werkt.
    _write_if_missing(os.path.join(var_dir, "index.html"), "")
    found = sorted(
        name for name in os.listdir(var_dir)
        if name.startswith(SECRET_PREFIX) and os.path.isdir(os.path.join(var_dir, name))
    )
    if found:
        return os.path.join(var_dir, found[0])
    path = os.path.join(var_dir, SECRET_PREFIX + secrets.token_hex(16))
    _mkdir(path)
    # Als twee verzoeken tegelijk de eerste waren: allebei dezelfde map kiezen.
    found = sorted(
        name for name in os.listdir(var_dir)
        if name.startswith(SECRET_PREFIX) and os.path.isdir(os.path.join(var_dir, name))
    )
    chosen = os.path.join(var_dir, found[0])
    if chosen != path:
        try:
            os.rmdir(path)
        except OSError:
            pass
    return chosen


class Store(object):
    """Toegang tot de bestanden van het spel."""

    def __init__(self, var_dir):
        try:
            self.root = secret_root(var_dir)
            self.games_dir = os.path.join(self.root, "games")
            self.rate_dir = os.path.join(self.root, "rate")
            _mkdir(self.games_dir)
            _mkdir(self.rate_dir)
        except OSError as exc:
            raise StorageError("kan de opslagmap niet gebruiken: %s" % exc.strerror)
        self.scores_path = os.path.join(self.root, "scores.json")
        self._salt = None

    # -- spellen ----------------------------------------------------------

    @staticmethod
    def new_token():
        """Een onraadbaar kaartje waarmee de browser zijn spel aanwijst."""
        return secrets.token_urlsafe(24)

    def game_path(self, token):
        if not isinstance(token, str) or not (16 <= len(token) <= 64):
            return None
        allowed = "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789-_"
        if not all(ch in allowed for ch in token):
            return None
        # De bestandsnaam is een hash van het kaartje. Wie de bestandsnaam
        # kent, kent daarmee het kaartje nog niet.
        digest = hashlib.sha256(token.encode("ascii")).hexdigest()[:40]
        return os.path.join(self.games_dir, digest + ".json")

    def game(self, token):
        """Open een spel met een slot erop. Gebruik: ``with store.game(t) as doc:``."""
        return LockedJson(self.game_path(token))

    def scores(self):
        return LockedJson(self.scores_path)

    # -- opruimen ---------------------------------------------------------

    def cleanup(self, max_age_seconds, now=None, limit=2000):
        """Gooi oude spellen en verlopen tellers weg."""
        now = time.time() if now is None else now
        removed = 0
        for folder, age in ((self.games_dir, max_age_seconds), (self.rate_dir, 3600)):
            try:
                names = set(os.listdir(folder)[:limit])
            except OSError:
                continue
            for name in names:
                path = os.path.join(folder, name)
                try:
                    old = now - os.path.getmtime(path) > age
                    if name.endswith(".json") and old:
                        os.remove(path)
                        removed += 1
                        if name + ".lock" in names:
                            os.remove(path + ".lock")
                    elif name.endswith(".tmp") and old:
                        os.remove(path)
                    elif name.endswith(".lock") and old and name[:-5] not in names:
                        os.remove(path)
                    elif name.endswith(".lock.d") and old:
                        os.rmdir(path)
                except OSError:
                    pass
        return removed

    # -- rem per bezoeker -------------------------------------------------

    def _visitor_key(self, address):
        """Een hash van het IP-adres; het adres zelf wordt nergens bewaard."""
        if self._salt is None:
            salt_path = os.path.join(self.root, "salt")
            _write_if_missing(salt_path, secrets.token_hex(16))
            try:
                with open(salt_path) as handle:
                    self._salt = handle.read().strip() or "x"
            except OSError:
                self._salt = "x"
        data = (self._salt + "|" + (address or "?")).encode("utf-8", "replace")
        return hashlib.sha256(data).hexdigest()[:24]

    def allow(self, address, bucket, limit, window_seconds, now=None):
        """Mag deze bezoeker dit nog doen? Telt per tijdvak."""
        now = time.time() if now is None else now
        path = os.path.join(self.rate_dir, self._visitor_key(address) + ".json")
        window = int(now // window_seconds)
        try:
            with LockedJson(path) as doc:
                data = doc.data if isinstance(doc.data, dict) else {}
                if data.get("w") != window:
                    data = {"w": window}
                count = int(data.get(bucket, 0)) + 1
                data[bucket] = count
                doc.data = data
            return count <= limit
        except (OSError, ValueError, StorageError):
            # Liever een speler te veel doorlaten dan het spel blokkeren.
            return True


class LockedJson(object):
    """Een JSON-bestand dat je leest, aanpast en veilig terugschrijft.

    Het slot zit op een apart ``.lock``-bestand. Het echte bestand wordt altijd
    in één keer vervangen (eerst een tijdelijk bestand, dan hernoemen), zodat
    er nooit een half geschreven spelstand kan achterblijven.
    """

    def __init__(self, path):
        if path is None:
            raise StorageError("ongeldige sleutel")
        self.path = path
        self.lock_path = path + ".lock"
        self.data = None
        self.exists = False
        self._original = None
        self._lock_handle = None
        self._lock_dir = None

    def __enter__(self):
        self._acquire()
        try:
            with open(self.path, "r", encoding="utf-8") as handle:
                text = handle.read()
            self.data = json.loads(text)
            self._original = text
            self.exists = True
        except (IOError, OSError):
            self.data = None
        except ValueError:
            self.data = None  # beschadigd bestand: behandel als leeg
        return self

    def __exit__(self, exc_type, exc, tb):
        try:
            if exc_type is None:
                if self.data is not None:
                    text = json.dumps(self.data, ensure_ascii=False, separators=(",", ":"))
                    if text != self._original:
                        self._write(text)
        finally:
            self._release()
        return False

    def _write(self, text):
        tmp = "%s.%s.tmp" % (self.path, secrets.token_hex(6))
        try:
            with open(tmp, "w", encoding="utf-8") as handle:
                handle.write(text)
                handle.flush()
            os.replace(tmp, self.path)
        except (IOError, OSError) as exc:
            self._remove(tmp)
            raise StorageError("schrijven mislukt: %s" % exc.strerror)

    @staticmethod
    def _remove(path):
        try:
            os.remove(path)
        except OSError:
            pass

    def _acquire(self):
        """Zet het slot. Eerst de gewone manier (flock); lukt dat niet, zoals
        op sommige netwerkschijven, dan met een slotmap."""
        if fcntl is not None:
            try:
                self._lock_handle = open(self.lock_path, "a")
                fcntl.flock(self._lock_handle.fileno(), fcntl.LOCK_EX)
                return
            except (IOError, OSError):
                self._close_handle()
        self._acquire_dir()

    def _acquire_dir(self):
        """Een map aanmaken lukt altijd maar één proces tegelijk, overal."""
        lock_dir = self.lock_path + ".d"
        deadline = time.time() + LOCK_WAIT_SECONDS
        while True:
            try:
                os.mkdir(lock_dir)
                self._lock_dir = lock_dir
                return
            except OSError:
                pass
            try:
                # Een slot van een proces dat is omgevallen ruimen we op.
                if time.time() - os.path.getmtime(lock_dir) > LOCK_STALE_SECONDS:
                    os.rmdir(lock_dir)
                    continue
            except OSError:
                pass
            if time.time() > deadline:
                raise StorageError("slot zetten duurde te lang")
            time.sleep(0.01)

    def _release(self):
        if self._lock_handle is not None:
            try:
                fcntl.flock(self._lock_handle.fileno(), fcntl.LOCK_UN)
            except (IOError, OSError):
                pass
            self._close_handle()
        if self._lock_dir is not None:
            try:
                os.rmdir(self._lock_dir)
            except OSError:
                pass
            self._lock_dir = None

    def _close_handle(self):
        if self._lock_handle is not None:
            try:
                self._lock_handle.close()
            except (IOError, OSError):
                pass
            self._lock_handle = None
