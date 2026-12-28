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
import os
import re
import sqlite3
import sys
import tempfile
import urllib.error
import urllib.parse
import urllib.request
import zipfile
from pathlib import Path

API = "https://quranenc.com/api/v1"
ARABIC = "https://quranenc.com/downloads/assets/Hafs_20.zip"
DATA = Path(__file__).resolve().parent / "data"
VERSES = 6236
MAX_DOWNLOAD = 30_000_000
MAX_UNZIPPED = 30_000_000
HOSTS = {"quranenc.com", "www.quranenc.com"}
KEY = re.compile(r"^[a-z0-9_]+$")
LANGUAGE = re.compile(r"^[a-z]{2,3}$")
PLACE = re.compile(r"^(\d{1,3})(?::(\d{1,3})(?:-(\d{1,3}))?)?$")
CONTROL = re.compile(r"[\x00-\x08\x0b-\x1f\x7f-\x9f]")


def clean(value):
    """Removes terminal control characters from text that came from outside this program."""
    return CONTROL.sub("", str(value))


def fetch(url, limit=MAX_DOWNLOAD):
    """Downloads from quranenc.com only, follows at most one HTTPS redirect to the same service, and caps the size."""
    parts = urllib.parse.urlsplit(url)
    if parts.scheme != "https" or parts.hostname not in HOSTS:
        raise ValueError("Refusing to download from an unexpected address")
    # Python's default User-Agent is refused by the server with "403 Forbidden", so the program gives its own name.
    request = urllib.request.Request(url, headers={"User-Agent": "offline-quran-example/1.1"})
    with urllib.request.build_opener(QuranRedirect).open(request, timeout=90) as response:
        final = urllib.parse.urlsplit(response.geturl())
        if final.scheme != "https" or final.hostname not in HOSTS:
            raise ValueError("The server redirected to an unexpected address")
        content = response.read(limit + 1)
    if len(content) > limit:
        raise ValueError("The answer is too large")
    return content


class QuranRedirect(urllib.request.HTTPRedirectHandler):
    """Allows only one redirect, and only to quranenc.com over HTTPS."""

    max_redirections = 1

    def redirect_request(self, req, fp, code, msg, headers, newurl):
        target = urllib.parse.urlsplit(urllib.parse.urljoin(req.full_url, newurl))
        if target.scheme != "https" or target.hostname not in HOSTS:
            raise ValueError("The server redirected to an unexpected address")
        return super().redirect_request(req, fp, code, msg, headers, newurl)


def unzip(content, suffix):
    with zipfile.ZipFile(io.BytesIO(content)) as archive:
        matches = [info for info in archive.infolist() if info.filename.endswith(suffix)]
        if not matches:
            raise ValueError(f"The archive has no {suffix} file")
        with archive.open(matches[0]) as member:
            data = member.read(MAX_UNZIPPED + 1)
    if len(data) > MAX_UNZIPPED:
        raise ValueError("The file in the archive is too large")
    return data


def translations(language=""):
    if language and not LANGUAGE.fullmatch(language):
        raise ValueError(f"Unexpected language code: {language}")
    address = f"{API}/translations/list/{language}" if language else f"{API}/translations/list"
    answer = json.loads(fetch(address))
    if not isinstance(answer, dict) or not isinstance(answer.get("translations"), list):
        raise ValueError("QuranEnc.com did not return a translation list.")
    return answer["translations"]


def write_atomic(path, content):
    """Writes a new file beside the target and moves it into place, without following a symlink at the target."""
    descriptor, name = tempfile.mkstemp(prefix=f".{path.name}-", dir=path.parent)
    temporary = Path(name)
    try:
        with os.fdopen(descriptor, "wb") as handle:
            handle.write(content)
        os.replace(temporary, path)
    except BaseException:
        temporary.unlink(missing_ok=True)
        raise


def write_json(path, value):
    write_atomic(path, json.dumps(value, ensure_ascii=False, indent=2).encode("utf-8"))


def check_data_folder():
    if DATA.is_symlink():
        sys.exit("The data folder must not be a symbolic link.")


def check_local(name):
    path = DATA / name
    if path.is_symlink():
        raise ValueError(f"Refusing to use the symbolic link {name} in the data folder.")
    return path


def download(key):
    """Saves a translation with its version. A broken download never replaces a good copy."""
    if not KEY.fullmatch(key):
        raise ValueError(f'"{key}" is not a translation key.')
    entry = next((entry for entry in translations() if isinstance(entry, dict) and entry.get("key") == key), None)
    if not entry:
        sys.exit(f'There is no translation called "{key}". Try: python quran.py list en')
    check_data_folder()
    DATA.mkdir(mode=0o700, exist_ok=True)
    descriptor, name = tempfile.mkstemp(prefix=f".{key}-", suffix=".download", dir=DATA)
    os.close(descriptor)
    fresh = Path(name)
    try:
        fresh.write_bytes(unzip(fetch(entry["database_url"]), ".sqlite"))
        database = sqlite3.connect(fresh)
        try:
            count, distinct, first_sura, last_sura, first_aya = database.execute(
                "SELECT count(*), count(DISTINCT sura || ':' || aya), min(sura), max(sura), min(aya) FROM translations"
            ).fetchone()
        finally:
            database.close()
        if count != VERSES or distinct != VERSES or first_sura != 1 or last_sura != 114 or first_aya != 1:
            raise ValueError(f"The download is not complete ({count} of {VERSES} verses).")
        details = {name: entry[name] for name in ("title", "version", "direction", "language_iso_code")}
        if any(not isinstance(value, str) or not value for value in details.values()):
            raise ValueError("The translation metadata is incomplete.")
        os.replace(fresh, check_local(f"{key}.sqlite"))
        fresh = None
        write_json(DATA / f"{key}.json", details)
        print(f'Saved {clean(details["title"])}, version {clean(details["version"])}.\n')
    except (ValueError, KeyError, OSError, sqlite3.Error, zipfile.BadZipFile, zipfile.LargeZipFile, RuntimeError, NotImplementedError) as error:
        if fresh is not None:
            fresh.unlink(missing_ok=True)
        sys.exit(f"The download is not valid: {clean(error)}. Please try again.")


def open_translation(key):
    if not KEY.fullmatch(key):
        raise ValueError(f'"{key}" is not a translation key.')
    check_data_folder()
    sqlite_file = check_local(f"{key}.sqlite")
    if sqlite_file.exists() and not database_ok(sqlite_file):
        sqlite_file.unlink()
    if not sqlite_file.exists():
        download(key)
    csv_file = check_local("arabic.csv")
    if not csv_file.exists():
        write_atomic(csv_file, unzip(fetch(ARABIC), ".csv"))
    details_file = check_local(f"{key}.json")
    try:
        details = json.loads(details_file.read_text(encoding="utf-8"))
        if not isinstance(details, dict) or any(not isinstance(details.get(field), str) or not details.get(field) for field in ("title", "version")):
            raise ValueError("The translation metadata is incomplete.")
    except (OSError, ValueError, TypeError, KeyError):
        if details_file.exists():
            details_file.unlink()
        download(key)
        details = json.loads(check_local(f"{key}.json").read_text(encoding="utf-8"))
    return sqlite3.connect(sqlite_file), details


def database_ok(path):
    try:
        database = sqlite3.connect(path)
        try:
            count, distinct, first_sura, last_sura, first_aya = database.execute(
                "SELECT count(*), count(DISTINCT sura || ':' || aya), min(sura), max(sura), min(aya) FROM translations"
            ).fetchone()
        finally:
            database.close()
        return count == VERSES and distinct == VERSES and first_sura == 1 and last_sura == 114 and first_aya == 1
    except sqlite3.DatabaseError:
        return False


def parse_arabic(path):
    with open(path, encoding="utf-8-sig", newline="") as file:
        rows = {(int(row["sura"]), int(row["aya"])): row["uthmani"] for row in csv.DictReader(file)}
    if not rows:
        raise ValueError("The Arabic text file is empty.")
    return rows


def arabic():
    path = check_local("arabic.csv")
    try:
        return parse_arabic(path)
    except (OSError, ValueError, TypeError, KeyError, csv.Error):
        if path.exists():
            path.unlink()
        write_atomic(path, unzip(fetch(ARABIC), ".csv"))
        return parse_arabic(path)


def show(rows, details):
    original = arabic()
    for sura, aya, text, footnotes in rows:
        print(f"[{sura}:{aya}]\n{clean(original.get((sura, aya), ''))}\n{clean(text)}")
        if footnotes:
            print(f"\n{clean(footnotes)}")
        print()
    # The condition for using the text: name the source, the translator and the version.
    print(f'QuranEnc.com, {clean(details["title"])}, version {clean(details["version"])}')


def read(key, place):
    match = PLACE.fullmatch(str(place).strip())
    if not match:
        raise ValueError(f"Write the verse as 2:255, 2:1-5 or 112 (got {place!r}).")
    sura_number = int(match.group(1))
    first_number = int(match.group(2) or 1)
    last_number = int(match.group(3) or (match.group(2) or 286))
    if not 1 <= sura_number <= 114 or first_number < 1 or last_number < first_number or last_number > 286:
        raise ValueError(f"The verse reference {place!r} is outside the Quran.")
    database, details = open_translation(key)
    try:
        rows = database.execute(
            "SELECT sura, aya, translation, footnotes FROM translations WHERE sura = ? AND aya BETWEEN ? AND ? ORDER BY aya",
            (sura_number, first_number, last_number),
        ).fetchall()
    finally:
        database.close()
    show(rows, details) if rows else print(f"There is no verse {place}.")


def search(key, phrase):
    if not phrase.strip():
        raise ValueError("Write a word or a phrase to search.")
    database, details = open_translation(key)
    # casefold() finds capital and small letters in every language; the LIKE of SQLite does it for English only.
    wanted = phrase.casefold()
    try:
        rows = [row for row in database.execute("SELECT sura, aya, translation, footnotes FROM translations ORDER BY id") if wanted in row[2].casefold()]
    finally:
        database.close()
    print(f"{len(rows)} verses\n")
    show(rows, details)


def update():
    check_data_folder()
    for file in sorted(DATA.glob("*.json")):
        if file.is_symlink():
            print(f"{clean(file.name)}: symbolic link, skipped.")
            continue
        try:
            saved = json.loads(file.read_text(encoding="utf-8"))["version"]
        except (OSError, ValueError, KeyError, TypeError):
            print(f"{clean(file.name)}: not a saved translation, skipped.")
            continue
        if not KEY.fullmatch(file.stem):
            print(f"{clean(file.name)}: unexpected file name, skipped.")
            continue
        query = urllib.parse.urlencode({"key": file.stem})
        current = json.loads(fetch(f"{API}/translations/updates?{query}"))["version"]
        if saved == current:
            print(f"{file.stem}: version {clean(saved)} is the newest.")
        else:
            print(f"{file.stem}: {clean(saved)} -> {clean(current)}")
            download(file.stem)


def main():
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8")  # Windows terminals need this for Arabic and other scripts.
    command, *values = sys.argv[1:] or ["help"]
    try:
        if command == "list" and len(values) == 1:
            for entry in translations(values[0]):
                print(f'{clean(entry["key"]):28} {clean(entry["version"]):8} {clean(entry["title"])}')
        elif command == "read" and len(values) == 2:
            read(*values)
        elif command == "search" and len(values) >= 2:
            search(values[0], " ".join(values[1:]))
        elif command == "update" and not values:
            update()
        else:
            print(__doc__)
    except (urllib.error.URLError, TimeoutError) as error:
        sys.exit(f"QuranEnc.com could not be reached: {clean(getattr(error, 'reason', error))}")
    except (ValueError, TypeError, KeyError, OSError, sqlite3.Error, csv.Error, zipfile.BadZipFile, zipfile.LargeZipFile, NotImplementedError) as error:
        sys.exit(f"{clean(error)}")


if __name__ == "__main__":
    main()
