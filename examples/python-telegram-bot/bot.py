"""A Telegram bot that answers with a verse or a hadith and always names the source.
Python 3.9 or newer, nothing to install.

    1. Open a chat with @BotFather in Telegram, send /newbot and copy the token it gives you.
    2. Linux and macOS:  export TELEGRAM_TOKEN="the token"
       PowerShell:       $env:TELEGRAM_TOKEN = "the token"
    3. python bot.py

Send the bot 2:255 for a verse, /hadith for a hadith, or any word to search the hadiths.
"""
import json
import os
import random
import re
import sys
import time
import urllib.error
import urllib.parse
import urllib.request

QURAN = "https://quranenc.com/api/v1"
HADITH = "https://hadeethenc.com/api/v1"
TELEGRAM = os.environ.get("TELEGRAM_API", "https://api.telegram.org")
LIMIT = 4096  # Telegram refuses longer messages.
MAX_CHARS = 5_000_000
COOLDOWN = 1.0  # One answer per chat per second, so one person cannot flood the source APIs.
HELP = "Send me:\n• a verse, for example 2:255\n• /hadith for a hadith\n• a word or a phrase to search the hadiths"
CONTROL = re.compile(r"[\x00-\x08\x0b-\x1f\x7f-\x9f]")
LANGUAGES = set()
BOT_USERNAME = ""
LAST_CHAT = {}


def clean(value):
    return CONTROL.sub("", str(value))


def ask(url, body=None, timeout=60):
    data = json.dumps(body).encode() if body else None
    # Python's default User-Agent is refused by both APIs, so the bot gives its own name.
    headers = {"User-Agent": "telegram-bot-example/1.1", "Content-Type": "application/json"}
    with urllib.request.urlopen(urllib.request.Request(url, data, headers), timeout=timeout) as response:
        content = response.read(MAX_CHARS + 1)
    if len(content) > MAX_CHARS:
        raise ValueError("the answer is too large")
    return json.loads(content) if content else None  # "Nothing found" is answered with 204 and no content.


def utf16_len(text):
    """Telegram measures message length in UTF-16 code units, not in characters."""
    return sum(2 if ord(char) > 0xFFFF else 1 for char in text)


def utf16_cut(text, room):
    kept = []
    used = 0
    for char in text:
        width = 2 if ord(char) > 0xFFFF else 1
        if used + width > room:
            break
        kept.append(char)
        used += width
    return "".join(kept)


def shorten(text, source):
    """Long texts are cut at the end of a word and say so; the source is never cut."""
    text = clean(text)
    source = clean(source)
    marker = " …\n\nThe full text is on the page below."
    room = LIMIT - utf16_len(source) - 2 - utf16_len(marker)
    if room < 0:
        return utf16_cut(source, LIMIT)
    if utf16_len(text) > room:
        cut = utf16_cut(text, room)
        if " " in cut:
            cut = cut.rsplit(" ", 1)[0]
        text = cut.rstrip() + marker
    return f"{text}\n\n{source}"


def verse(language, sura, aya):
    listed = ask(f"{QURAN}/translations/list/{urllib.parse.quote(language)}") or {}
    available = listed.get("translations") or []
    if not available:
        available = (ask(f"{QURAN}/translations/list/en") or {}).get("translations") or []
    if not available:
        return "There is no translation available right now."
    chosen = available[0] if isinstance(available[0], dict) else None
    if not chosen or not isinstance(chosen.get("key"), str):
        return "There is no translation available right now."
    key = urllib.parse.quote(chosen["key"])
    try:
        result = (ask(f"{QURAN}/translation/aya/{key}/{sura}/{aya}") or {}).get("result")
    except urllib.error.HTTPError as error:
        if error.code == 404:
            return f"There is no verse {sura}:{aya}."
        raise
    if not isinstance(result, dict):
        return f"There is no verse {sura}:{aya}."
    text = "\n\n".join(value for value in (result.get("arabic_text"), result.get("translation"), result.get("footnotes")) if isinstance(value, str) and value)
    if not text:
        return f"There is no verse {sura}:{aya}."
    page = f'https://quranenc.com/en/browse/{key}/{sura}/{aya}'
    title = chosen.get("title") if isinstance(chosen.get("title"), str) else ""
    version = chosen.get("version") if isinstance(chosen.get("version"), str) else ""
    return shorten(text, f"{sura}:{aya} · {title}, version {version}\n{page}")


def hadith_text(language, number):
    query = urllib.parse.urlencode({"language": language, "id": number})
    try:
        entry = ask(f"{HADITH}/hadeeths/one?{query}")
    except urllib.error.HTTPError as error:
        if error.code == 404:
            return f"There is no hadith number {number}."
        raise
    if not isinstance(entry, dict) or not isinstance(entry.get("hadeeth"), str):
        return f"There is no hadith number {number}."
    page = f"https://hadeethenc.com/{urllib.parse.quote(language)}/browse/hadith/{urllib.parse.quote(str(number))}"
    credit = " · ".join(value for value in (entry.get("grade"), entry.get("attribution")) if isinstance(value, str) and value)
    return shorten(entry["hadeeth"], (f"{credit}\n" if credit else "") + page)


def any_hadith(language):
    query = urllib.parse.urlencode({"language": language, "category_id": 5, "per_page": 1})
    listing = f"{HADITH}/hadeeths/list?{query}&page="
    try:
        first = ask(listing + "1") or {}
    except urllib.error.HTTPError as error:
        if error.code == 404:
            return "No hadith was found in this language."
        raise
    meta = first.get("meta") if isinstance(first, dict) and isinstance(first.get("meta"), dict) else {}
    last_page = meta.get("last_page")
    try:
        total = int(last_page) if last_page is not None else int(meta.get("total_items") or 0)
    except (TypeError, ValueError):
        total = 0
    if total <= 0:
        return "No hadith was found in this language."
    try:
        picked = ask(listing + str(random.randint(1, total))) or {}
    except urllib.error.HTTPError as error:
        if error.code == 404:
            return "No hadith was found in this language."
        raise
    if not isinstance(picked, dict):
        return "No hadith was found in this language."
    data = picked.get("data") or []
    if not data or not isinstance(data[0], dict) or "id" not in data[0]:
        return "No hadith was found in this language."
    return hadith_text(language, data[0]["id"])


def search(language, phrase):
    shown = clean(phrase[:60])
    query = urllib.parse.urlencode({"language": language, "phrase": phrase[:60]})
    found = ask(f"{HADITH}/hadeeths/search?{query}")
    if not isinstance(found, list) or not found or not isinstance(found[0], dict) or "id" not in found[0]:
        return f"Nothing found for “{shown}” in HadeethEnc.com. This says nothing about a hadith itself: the site publishes a selection."
    return hadith_text(language, found[0]["id"])


def answer(message):
    raw_text = message.get("text")
    text = raw_text.strip() if isinstance(raw_text, str) else ""
    sender = message.get("from")
    sender = sender if isinstance(sender, dict) else {}
    code = sender.get("language_code")
    language = (code.split("-")[0].lower() if isinstance(code, str) else "en")
    if language not in LANGUAGES:
        language = "en"
    command = re.fullmatch(r"/hadith(?:@(\w+))?", text, flags=re.IGNORECASE)
    if command:
        mentioned = command.group(1)
        if mentioned and BOT_USERNAME and mentioned.lower() != BOT_USERNAME.lower():
            return None
        return any_hadith(language)
    place = re.fullmatch(r"(\d{1,3})\s*[:٫،.]\s*(\d{1,3})", text)
    if place:
        sura, aya = int(place[1]), int(place[2])
        if not 1 <= sura <= 114 or not 1 <= aya <= 286:
            return f"There is no verse {sura}:{aya}."
        return verse(language, sura, aya)
    if text.startswith("/") or len(text) < 3:
        return HELP
    return search(language, text)


def describe(error, token):
    text = str(error)
    if token:
        text = text.replace(token, "***")
    return clean(text)


def retry_after(error):
    try:
        body = json.loads(error.read(65_536).decode("utf-8"))
        value = float((body.get("parameters") or {}).get("retry_after", 5))
        return min(max(value, 1.0), 300.0)
    except (OSError, ValueError, TypeError, AttributeError):
        return 5.0


def main():
    global BOT_USERNAME
    token = (os.environ.get("TELEGRAM_TOKEN") or "").strip()
    if not token:
        sys.exit(__doc__)
    if any(char.isspace() for char in token):
        sys.exit("TELEGRAM_TOKEN is malformed. Copy it again from @BotFather.")
    api = f"{TELEGRAM.rstrip('/')}/bot{token}"
    try:
        languages = ask(f"{HADITH}/languages") or []
        LANGUAGES.update(entry["code"] for entry in languages if isinstance(entry, dict) and "code" in entry)
        me = ask(f"{api}/getMe") or {}
        username = (me.get("result") or {}).get("username")
        if not username:
            raise ValueError("Telegram did not return the bot username")
        BOT_USERNAME = str(username)
    except (urllib.error.URLError, TimeoutError, ValueError, TypeError, KeyError, OSError) as error:
        sys.exit(f"Could not start the bot: {describe(error, token)}")
    print(f"@{BOT_USERNAME} is running. Press Ctrl+C to stop.")
    offset = 0
    while True:
        try:
            updates = ask(f"{api}/getUpdates?timeout=50&offset={offset}", timeout=70) or {}
        except urllib.error.HTTPError as error:
            if error.code == 401:
                sys.exit("Telegram refused the token. Copy it again from @BotFather.")
            time.sleep(retry_after(error) if error.code == 429 else 5)
            continue
        except (urllib.error.URLError, TimeoutError, ValueError, OSError):
            time.sleep(5)  # The connection dropped or an answer was malformed: wait and go on.
            continue
        except Exception:
            time.sleep(5)
            continue
        if not isinstance(updates, dict) or not isinstance(updates.get("result"), list):
            time.sleep(5)
            continue
        for update in updates.get("result") or []:
            if not isinstance(update, dict) or not isinstance(update.get("update_id"), int):
                continue
            next_offset = update["update_id"] + 1
            message = update.get("message")
            if not isinstance(message, dict):
                offset = next_offset
                continue
            chat_data = message.get("chat")
            chat = chat_data.get("id") if isinstance(chat_data, dict) else None
            if not isinstance(chat, (int, str)):
                offset = next_offset
                continue
            now = time.monotonic()
            if len(LAST_CHAT) > 1000:
                for old_chat, stamp in list(LAST_CHAT.items()):
                    if now - stamp >= COOLDOWN:
                        del LAST_CHAT[old_chat]
            if now - LAST_CHAT.get(chat, 0.0) < COOLDOWN:
                offset = next_offset
                continue
            try:
                reply = answer(message)
            except (urllib.error.URLError, TimeoutError):
                reply = "The source did not answer. Please try again in a minute."
            except Exception:
                reply = "Something went wrong with that message. Please try another one."
            if not reply:
                offset = next_offset
                continue
            LAST_CHAT[chat] = now
            try:
                ask(f"{api}/sendMessage", {"chat_id": chat, "text": reply, "link_preview_options": {"is_disabled": True}})
            except urllib.error.HTTPError as error:
                if error.code == 401:
                    sys.exit("Telegram refused the token. Copy it again from @BotFather.")
                if error.code == 429 or error.code >= 500:
                    time.sleep(retry_after(error) if error.code == 429 else 5)
                    # Do not advance offset: Telegram delivers this update again after the pause.
                    break
                # The chat or message was rejected (for example a blocked bot); dropping it prevents a permanent retry loop.
                offset = next_offset
                continue
            except (urllib.error.URLError, TimeoutError, ValueError, OSError):
                time.sleep(5)
                break
            offset = next_offset


if __name__ == "__main__":
    try:
        main()
    except KeyboardInterrupt:
        pass
