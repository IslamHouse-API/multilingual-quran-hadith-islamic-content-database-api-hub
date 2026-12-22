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
HELP = "Send me:\n• a verse, for example 2:255\n• /hadith for a hadith\n• a word or a phrase to search the hadiths"


def ask(url, body=None, timeout=60):
    data = json.dumps(body).encode() if body else None
    # Python's default User-Agent is refused by both APIs, so the bot gives its own name.
    headers = {"User-Agent": "telegram-bot-example/1.0", "Content-Type": "application/json"}
    with urllib.request.urlopen(urllib.request.Request(url, data, headers), timeout=timeout) as response:
        content = response.read()
    return json.loads(content) if content else None  # "Nothing found" is answered with 204 and no content.


def shorten(text, source):
    """Long texts are cut at the end of a word and say so; the source is never cut."""
    room = LIMIT - len(source) - 40
    if len(text) > room:
        text = text[:room].rsplit(" ", 1)[0] + " …\n\nThe full text is on the page below."
    return f"{text}\n\n{source}"


def verse(language, sura, aya):
    available = ask(f"{QURAN}/translations/list/{language}")["translations"] or ask(f"{QURAN}/translations/list/en")["translations"]
    chosen = available[0]
    try:
        result = ask(f'{QURAN}/translation/aya/{chosen["key"]}/{sura}/{aya}')["result"]
    except urllib.error.HTTPError as error:
        if error.code == 404:
            return f"There is no verse {sura}:{aya}."
        raise
    text = "\n\n".join(filter(None, [result["arabic_text"], result["translation"], result["footnotes"]]))
    page = f'https://quranenc.com/en/browse/{chosen["key"]}/{sura}/{aya}'
    return shorten(text, f'{sura}:{aya} · {chosen["title"]}, version {chosen["version"]}\n{page}')


def hadith_text(language, number):
    entry = ask(f"{HADITH}/hadeeths/one?language={language}&id={number}")
    page = f"https://hadeethenc.com/{language}/browse/hadith/{number}"
    return shorten(entry["hadeeth"], " · ".join(filter(None, [entry["grade"], entry["attribution"]])) + f"\n{page}")


def any_hadith(language):
    listing = f"{HADITH}/hadeeths/list?language={language}&category_id=5&per_page=1&page="
    total = int(ask(listing + "1")["meta"]["total_items"])
    return hadith_text(language, ask(listing + str(random.randint(1, total)))["data"][0]["id"])


def search(language, phrase):
    found = ask(f"{HADITH}/hadeeths/search?language={language}&phrase={urllib.parse.quote(phrase[:60])}")
    if not found:
        return f"Nothing found for “{phrase}” in HadeethEnc.com. This says nothing about a hadith itself: the site publishes a selection."
    return hadith_text(language, found[0]["id"])


def answer(message):
    text = message.get("text", "").strip()
    language = message.get("from", {}).get("language_code", "en").split("-")[0]
    place = re.fullmatch(r"(\d{1,3})\s*[:٫،.]\s*(\d{1,3})", text)
    if place:
        return verse(language, int(place[1]), int(place[2]))
    if language not in LANGUAGES:
        language = "en"
    if text.startswith("/hadith"):
        return any_hadith(language)
    if text.startswith("/") or len(text) < 3:
        return HELP
    return search(language, text)


LANGUAGES = set()


def main():
    token = os.environ.get("TELEGRAM_TOKEN") or sys.exit(__doc__)
    api = f"{TELEGRAM}/bot{token}"
    LANGUAGES.update(entry["code"] for entry in ask(f"{HADITH}/languages"))
    print(f'@{ask(f"{api}/getMe")["result"]["username"]} is running. Press Ctrl+C to stop.')
    offset = 0
    while True:
        try:
            for update in ask(f"{api}/getUpdates?timeout=50&offset={offset}", timeout=70)["result"]:
                offset = update["update_id"] + 1
                message = update.get("message")
                if not message:
                    continue
                try:
                    reply = answer(message)
                except (urllib.error.URLError, TimeoutError):
                    reply = "The source did not answer. Please try again in a minute."
                ask(f"{api}/sendMessage", {"chat_id": message["chat"]["id"], "text": reply, "link_preview_options": {"is_disabled": True}})
        except urllib.error.HTTPError as error:
            if error.code == 401:
                sys.exit("Telegram refused the token. Copy it again from @BotFather.")
            time.sleep(5)
        except (urllib.error.URLError, TimeoutError):
            time.sleep(5)  # The connection dropped: wait a little and go on.


if __name__ == "__main__":
    try:
        main()
    except KeyboardInterrupt:
        pass
