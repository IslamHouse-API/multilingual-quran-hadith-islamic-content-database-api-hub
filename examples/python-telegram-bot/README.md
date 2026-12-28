# Telegram bot

Answers with a verse, a hadith or a search result, in the language of the person who asks when the text exists in it, and always with the source. One file, no packages to install.

1. In Telegram, open a chat with [@BotFather](https://t.me/BotFather), send `/newbot` and copy the token.
2. Give the token to the program without writing it in the code:

   ```bash
   export TELEGRAM_TOKEN="the token"        # Linux and macOS
   ```

   ```powershell
   $env:TELEGRAM_TOKEN = "the token"        # Windows PowerShell
   ```

3. Run it:

   ```bash
   python bot.py
   ```

| Message | Answer |
|---|---|
| `2:255` | The verse in Arabic, its translation, the footnotes and the version |
| `/hadith` | A hadith with its grade and source |
| `patience` | The closest hadith to the word or phrase |

## Good habits it already follows

- The text is sent exactly as published. When it is too long for Telegram it is cut at the end, and the message says so and links to the full page.
- "Nothing found" never becomes "this hadith is weak": the site publishes a selection, and the bot says that.
- The token stays out of the code. If you publish your bot on GitHub, never commit it.
- If the internet drops, the bot waits and continues.
- Each chat gets at most one answer per second, and a message that fails to send is retried after the pause instead of being dropped.

The same file works for other apps: only `main()` knows about Telegram.
