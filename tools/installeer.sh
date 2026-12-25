#!/bin/sh
# Zet de spelletjes klaar op de webruimte (Strato of een andere Linux-server).
#
# Gebruik, vanuit de map waar je het project met git hebt opgehaald:
#
#     sh tools/installeer.sh ../jelster-games
#
# Het argument is de map waar de site moet komen (wordt gemaakt als hij nog
# niet bestaat). Je kunt dit zo vaak draaien als je wilt, ook na een update:
# spelstanden en ranglijsten (in _var) blijven staan.
set -eu

if [ $# -ne 1 ]; then
    echo "Gebruik: sh tools/installeer.sh <doelmap>   bijvoorbeeld: ../jelster-games"
    exit 1
fi

BRON=$(cd "$(dirname "$0")/.." && pwd)
mkdir -p "$1"
DOEL=$(cd "$1" && pwd)

if [ ! -f "$BRON/site/api/jelster.cgi" ]; then
    echo "Ik vind de map site/ niet naast dit script. Draai het vanuit het opgehaalde project."
    exit 1
fi
case "$DOEL/" in
    "$BRON"/*) echo "Kies een doelmap BUITEN de projectmap, bijvoorbeeld ../jelster-games"; exit 1 ;;
esac

echo "1/5  Bestanden kopieren naar $DOEL"
cp -R "$BRON/site/." "$DOEL/"

echo "2/5  Rechten zetten"
find "$DOEL" -type d -exec chmod 755 {} +
find "$DOEL" -type f -exec chmod 644 {} +
chmod 755 "$DOEL/api/jelster.cgi"

echo "3/5  De projectmap zelf afschermen voor bezoekers"
if [ ! -f "$BRON/.htaccess" ]; then
    printf '%s\n' '<IfModule mod_authz_core.c>' '    Require all denied' '</IfModule>' \
        '<IfModule !mod_authz_core.c>' '    Order deny,allow' '    Deny from all' '</IfModule>' > "$BRON/.htaccess"
fi

echo "4/5  Kopie van het script in cgi-bin (Strato voert scripts daar uit)"
CGIBIN="$(dirname "$DOEL")/cgi-bin"
mkdir -p "$CGIBIN"
cp "$DOEL/api/jelster.cgi" "$CGIBIN/jelster.cgi"
chmod 755 "$CGIBIN" "$CGIBIN/jelster.cgi"

echo "5/5  Proefdraaien: werkt Python hier?"
PY=$(sed -n '1s/^#! *//p' "$DOEL/api/jelster.cgi")
if [ ! -x "$PY" ]; then
    echo "     LET OP: $PY bestaat hier niet. Zoek Python met:  which python3"
    echo "     en zet dat pad op de eerste regel van api/jelster.cgi en cgi-bin/jelster.cgi."
    exit 1
fi
echo "     $("$PY" --version 2>&1)"
for SCRIPT in "$DOEL/api/jelster.cgi" "$CGIBIN/jelster.cgi"; do
    UIT=$(REQUEST_METHOD=GET QUERY_STRING=action=health REMOTE_ADDR=127.0.0.1 "$SCRIPT" 2>&1 || true)
    case "$UIT" in
        *'"ok":true'*'"storage":true'*) echo "     in orde: $SCRIPT" ;;
        *) echo "     NIET in orde: $SCRIPT"; echo "$UIT" | tail -5 ;;
    esac
done

echo
echo "Klaar. Open nu in je browser:  https://<jouw-adres>/check.html"
