"""Read and search the QuranEnc translations without internet. Python 3.9 or newer, nothing to install.

    python quran.py list en                         translations available in a language
    python quran.py read english_saheeh 2:255       a verse, a range (2:1-5) or a whole surah (112)
    python quran.py search english_saheeh patience  verses that contain a word or a phrase
    python quran.py update                          download again the translations that have a newer version

The first use of a translation saves its database (about 1 MB) in the folder "data". After that no internet is needed.
"""
import csv
import io
import json
import sqlite3
import sys
import urllib.error
import urllib.request
import zipfile
from pathlib import Path

API = "https://quranenc.com/api/v1"
ARABIC = "https://quranenc.com/downloads/assets/Hafs_20.zip"
DATA = Path(__file__).resolve().parent / "data"
VERSES = 6236


def fetch(url):
    # Python's default User-Agent is refused by the server with "403 Forbidden", so the program gives its own name.
    request = urllib.request.Request(url, headers={"User-Agent": "offline-quran-example/1.0"})
    with urllib.request.urlopen(request, timeout=90) as response:
        return response.read()


def unzip(content, suffix):
    archive = zipfile.ZipFile(io.BytesIO(content))
    return archive.read(next(name for name in archive.namelist() if name.endswith(suffix)))


def translations(language=""):
    return json.loads(fetch(f"{API}/translations/list/{language}" if language else f"{API}/translations/list"))["translations"]


def download(key):
    """Saves a translation with its version. A broken download never replaces a good copy."""
    entry = next((entry for entry in translations() if entry["key"] == key), None)
    if not entry:
        sys.exit(f'There is no translation called "{key}". Try: python quran.py list en')
    DATA.mkdir(exist_ok=True)
    fresh = DATA / f"{key}.download"
    fresh.write_bytes(unzip(fetch(entry["database_url"]), ".sqlite"))
    database = sqlite3.connect(fresh)
    count = database.execute("SELECT count(*) FROM translations").fetchone()[0]
    database.close()
    if count != VERSES:
        fresh.unlink()
        sys.exit(f"The download is not complete ({count} of {VERSES} verses). Please try again.")
    fresh.replace(DATA / f"{key}.sqlite")
    details = {name: entry[name] for name in ("title", "version", "direction", "language_iso_code")}
    (DATA / f"{key}.json").write_text(json.dumps(details, ensure_ascii=False, indent=2), encoding="utf-8")
    print(f'Saved {details["title"]}, version {details["version"]}.\n')


def open_translation(key):
    if not (DATA / f"{key}.sqlite").exists():
        download(key)
    if not (DATA / "arabic.csv").exists():
        (DATA / "arabic.csv").write_bytes(unzip(fetch(ARABIC), ".csv"))
    details = json.loads((DATA / f"{key}.json").read_text(encoding="utf-8"))
    return sqlite3.connect(DATA / f"{key}.sqlite"), details


def arabic():
    with open(DATA / "arabic.csv", encoding="utf-8-sig", newline="") as file:
        return {(int(row["sura"]), int(row["aya"])): row["uthmani"] for row in csv.DictReader(file)}


def show(rows, details):
    original = arabic()
    for sura, aya, text, footnotes in rows:
        print(f"[{sura}:{aya}]\n{original[sura, aya]}\n{text}")
        if footnotes:
            print(f"\n{footnotes}")
        print()
    # The condition for using the text: name the source, the translator and the version.
    print(f'QuranEnc.com, {details["title"]}, version {details["version"]}')


def read(key, place):
    sura, _, verses = place.partition(":")
    first, _, last = verses.partition("-")
    first = int(first or 1)
    last = int(last or (first if verses else 286))
    database, details = open_translation(key)
    rows = database.execute(
        "SELECT sura, aya, translation, footnotes FROM translations WHERE sura = ? AND aya BETWEEN ? AND ? ORDER BY aya",
        (int(sura), first, last),
    ).fetchall()
    show(rows, details) if rows else print(f"There is no verse {place}.")


def search(key, phrase):
    database, details = open_translation(key)
    # casefold() finds capital and small letters in every language; the LIKE of SQLite does it for English only.
    wanted = phrase.casefold()
    rows = [row for row in database.execute("SELECT sura, aya, translation, footnotes FROM translations ORDER BY id") if wanted in row[2].casefold()]
    print(f"{len(rows)} verses\n")
    show(rows, details)


def update():
    for file in sorted(DATA.glob("*.json")):
        saved = json.loads(file.read_text(encoding="utf-8"))["version"]
        current = json.loads(fetch(f"{API}/translations/updates?key={file.stem}"))["version"]
        if saved == current:
            print(f"{file.stem}: version {saved} is the newest.")
        else:
            print(f"{file.stem}: {saved} -> {current}")
            download(file.stem)


def main():
    sys.stdout.reconfigure(encoding="utf-8")  # Windows terminals need this for Arabic and other scripts.
    command, *values = sys.argv[1:] or ["help"]
    try:
        if command == "list" and len(values) == 1:
            for entry in translations(values[0]):
                print(f'{entry["key"]:28} {entry["version"]:8} {entry["title"]}')
        elif command == "read" and len(values) == 2:
            read(*values)
        elif command == "search" and len(values) >= 2:
            search(values[0], " ".join(values[1:]))
        elif command == "update":
            update()
        else:
            print(__doc__)
    except urllib.error.URLError as error:
        sys.exit(f"QuranEnc.com could not be reached: {error.reason}")


if __name__ == "__main__":
    main()
