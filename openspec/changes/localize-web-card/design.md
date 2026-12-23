# Design

## Context

What the card is today, on `main` at `d7f1f3c`:

- `litres.crosspoint-plugin/plugin.js` holds 103 texts, listed at the end. Some are written whole, and others are joined from pieces, such as `'Sending failed: ' + why`. They are in the constants at the top (`MAY_STAY_ACTIVE`, `SHELVES`, `SORTS`), in functions outside the card (`cantSend()`, `sizeText()`, `countText()`, `progressText()`, `toBook()`), and in the card's own markup.
- The file has only ASCII characters so far.
- Tests look for the English text: `test/litres-plugin.test.mjs`, `test/litres-library.test.mjs`, and `test/manifest.test.mjs`, which reads some of it from `plugin.js`'s source, such as `>Show my books</button>`. `dev/simulator/check.mjs` looks for it in headless Chrome.

What the firmware does, read in the sources of 2.0.0 and 2.1.0:

- `/plugin?name=litres&file=<file>` serves any file in the plugin's folder, whatever its size. The caps in `docs/sd-plugins.md` are on other things: 8 KB for `device.json`, 2 KB for the token file, and 16 KB for a README the reader itself shows. 2.1.0 gives a plugin's script 30 seconds to load. The browser keeps the file and asks each time whether it changed, for which the reader reads the whole file to compute its hash.
- Plugin Hub installs every file the manifest's `files` lists, up to 8 MB each, by its build script on 2026-12-22.
- `plugin.js` is served as `application/javascript` with no charset, and the browser then reads it in the page's encoding. The Plugins page and the headless `/plugins-run` page both say UTF-8. On 2026-12-22, Chrome showed Cyrillic letters correctly from a script that a local server sent the same way.
- The pages' `<html>` names no language.

What tells the languages apart:

- **The browser's.** `navigator.languages` lists the languages the user prefers, in order, without a request. Safari [lists only the first](https://developer.mozilla.org/en-US/docs/Web/API/Navigator/languages), so that pages can't tell users apart by the list. WebKit on this Mac did the same on 2026-12-23: for Kazakh, then Russian, it gave `["kk"]`.
- **The reader's.** The firmware has no request made for it, but there are two ways round. `/.crosspoint/settings.json` holds the language's code, such as `"RU"`, and `/download` serves that file, as it isn't one of the protected ones. It is the firmware's own file, in no document for plugins. And `GET /api/settings` names the settings in the reader's language, so the card could compare one name with the known Russian one. On 2.1.0, `?keys=` asks for one setting; 2.0.0 sends the whole list.

## Goals / Non-Goals

**Goals:**
- A user sees the card in Russian or English without setting anything.
- The English card stays as it is in 0.14.0, but for the four messages of §10 and the two fields of §11, so the other existing tests pass with their expected text untouched.
- A text can't ship in one language only.
- The guides, the tests and the simulator check each know which language they look at.

**Non-Goals:**
- A framework for any number of languages. The table takes a third one, but nothing here is built for it.
- Changing what the card says or does in English, other than §10 and §11.
- Asking Litres for its data in the card's language. The Litres site decides that.

## Decisions

### 1. The browser's language, with no setting

The card takes the first of the browser's preferred languages that is Russian or English, by the part of the tag before the hyphen, and English when there is none. It does so once, as the script runs.

- Whoever reads the card reads it in this browser, and has already told it which languages they read. It costs no request, can't fail, and is known before the card shows its first word.
- Going down the list, rather than looking at its first entry alone, gives Russian to a user who prefers Kazakh, then Russian, then English. A user who prefers English, then Russian, gets English.
- In Safari the list has one entry, so the user who prefers Kazakh, then Russian, gets English there. A page has no other way to learn the rest, so both guides say that in Safari Russian has to come first.

Alternatives considered:

- **The reader's language.** It would match the menus on the reader, but the card names none of them, and CrossPoint's page around the card is in English either way. It costs a request to the reader each time the card opens, before the first word, and needs an answer for when it fails. Both ways to learn it lean on something the firmware doesn't promise: its own settings file, or the wording of one of its translations. And the two can differ: a reader starts out in English, and a user with a phone in Russian may leave it so.
- **A switch on the card.** It needs a control, a place to keep the choice outside the plugin's folder, as for the site, and a read before the first word. The only user it helps is one who wants the card in another language than everything else in their browser, and the browser's own settings already do that. If users ask for it, it can be added in front of the browser's list.

### 2. One table in `plugin.js`

`const STRINGS = { en: {…}, ru: {…} }` at the top of `plugin.js` holds every text, under the keys listed below. `t(key, values)` gives the text in the card's language. `SHELVES` and `SORTS` hold keys in place of labels.

- Each entry is a whole sentence or label, never a piece to join, because word order and case differ. "Finished" is «Прочитанные» on the shelf and «Прочитана» on a row, so it has two keys. "Sending failed: …" becomes five entries, one for each reason.
- A value goes in by name, as in `{status}`. `t()` fills all of them in one pass, with a function as the replacement, so a book's title with `{n}` or `$&` in it comes out as it is.
- Entries hold no markup. The code that writes HTML escapes each value, as today, and passes the markup around it in the value: `t('signedInAs', { name: '<strong>' + escapeHtml(name) + '</strong>' })`.
- `t()` has no fallback to English for a missing key. The tests don't let one ship (§6), and a fallback would hide it.
- The Russian text is written as it reads, in UTF-8, not as `\u` escapes. Only the no-break space is one, `\u00a0`, since it can't be told from a plain space.

Moving the texts changes one thing in English: "your Litres account", shown when Litres gives no name, is no longer bold, since «Вы вошли в аккаунт Литрес.» can't be made from "Signed in as {name}."

Alternatives considered:

- **A file of strings beside `plugin.js`.** The firmware and the Hub allow it. But the card would need one more request to the reader before its first word, and a message in both languages for when that request fails. It would save about 9 KB of the file the reader serves already.
- **The English text as the key.** No keys to invent, but "Finished" needs two translations, and rewording an English message would lose its Russian one.

### 3. Numbers

- **Counts.** `count` and `matches` have one form for each category `Intl.PluralRules` gives the language: `one` and `other` in English; `one`, `few`, `many` and `other` in Russian. `t()` picks by the value `n`. The number itself is written as today, without a separator for thousands.
- **Sizes.** `sizeText()` keeps `toFixed(1)`, and swaps the point for a comma in Russian. So the English sizes need no new check.
- **No-break spaces.** The Russian percent, КБ and МБ have one before them. English keeps its plain space.
- **Dates.** The card shows only the year a book was written, which needs no format. The first change to show a date should use `Intl.DateTimeFormat` or `Intl.RelativeTimeFormat` with the card's language.
- **Sorting** stays as it is in both languages: by title and author, with the Russian collation 0.14.0 uses.

### 4. Errors

An error's sentence is in the card's language, and what comes from elsewhere goes into it unchanged:

- An HTTP status is a value: "HTTP {status}" in both languages.
- The device's errors, such as `/api/plugin-fs 500: SD card write failed`, come from the firmware and CrossPoint's page in English. The card puts them after a colon as they are: «Не удалось сохранить адрес: /api/plugin-fs 500: SD card write failed». Translating them would mean keeping a list of the firmware's messages, and a user who reports one gives the words the developer can search for.
- Litres' error texts never reach the card. It already chooses its own sentence by the error's type or code, and goes on doing so.

### 5. Around the card

- The card's element gets `lang="ru"` in Russian, so a screen reader picks a Russian voice. In English it stays without one, as today, so nothing changes for the Russian titles an English card shows.
- The heading stays "Litres", the plugin's name in Plugin Hub, on the reader and in the page's own list of plugins. The service is «Литрес» in Russian sentences, as in the guide.
- The Russian texts follow `README.ru.md`: «ридер», «карта памяти», «сеанс», «карточка», «скачивания», and «вы» in lower case. Its bracketed translations become the names of the buttons, but for case. Progress reads like CrossPoint's own Russian: «Загрузка книг...».
- The reader's lists stay "Reading now" and "Finished", next to «Читаю сейчас» and «Прочитанные» on the card. The guide says which goes with which. Putting the English name on the shelf too, as in «Читаю сейчас (Reading now) (12)», would clutter the menu for everyone to explain it once.

### 6. The tests

- **Language in the harness.** `loadPlugin()` gets a `languages` option and gives the sandbox a `navigator` with it, `['en-US']` by default. So every existing test runs the English card, and says so.
- **The table.** `test/card-language.test.mjs` reads `STRINGS` out of `plugin.js`, as `test/contract-check.test.mjs` reads `SITES`, and lists what is wrong with it: a key in one language only, an entry whose values differ, a missing plural form, an entry with markup, a Russian entry without a Cyrillic letter, a key nothing uses. The shipped table gives an empty list, and a copy with each fault gives that fault, as `test/readme.test.mjs` does for the guides.
- **Text outside the table.** The same file scans the string literals of `plugin.js` outside `STRINGS`, with comments and tags taken out. It reports two words with a space between them, any word next to a tag, a lone capitalised word, and a `placeholder`, `title` or `aria-label` with text in it. Tried without the last part on 0.14.0's `plugin.js`, the rule reported three literals that aren't the card's text: `'use strict'`, the file name pattern and one style. Those are its exceptions. It missed the search box's placeholder, for which the last part is there, and a few short pieces: ` KB`, ` MB`, `, book `, `% read` and `DRM-protected`.
- **The Russian card.** The tests run the card in Russian against the fake through the steps of the spec's "Russian card" scenario and compare what it shows. The requests of one such run are compared with the English card's.
- `test/manifest.test.mjs` checks the English guide against `STRINGS.en` in place of the source's markup.

### 7. The simulator check

- `launchBrowser(chrome, languages)` starts Chrome with `--accept-lang=<languages>`, `en-US,en` by default. On a Mac on 2026-12-22, `--accept-lang=ru-RU,ru` made `navigator.languages` `["ru-RU","ru"]`, while `--lang=ru` changed nothing. Without the flag Chrome takes the computer's languages, so the check would fail on one that prefers Russian.
- A new step, "web UI in Russian", comes after "web UI library". It opens the card with `ru-RU,ru`, checks who is signed in, loads the library, and checks the count, the four shelves and the card's `lang`. It is the only test in which the firmware's own web server serves the Russian text to a real browser, so it is what would catch a wrong encoding. It takes one more simulator start and library load.

### 8. The guides

- **`README.ru.md`** gives the 28 names it takes from the card in Russian, with no brackets: **Показать мои книги** in place of **Show my books** (показать мои книги). It also changes the texts it quotes, «43% read», «Finished» and the question before sending again, and the names in running text, such as "нажать Send". The reader's lists, Plugin Hub and CrossPoint's web page stay in English with a translation. The introduction says so. It also says that the card follows the browser, and sends a user whose card is in English to `README.md` for its names.
- **`README.md`** gets the same paragraph on the card's language in the same place, after the list in "What it does".
- **"Полки и сортировка"** ties the shelves to the reader's lists: «**Читаю сейчас**: книги из списка Reading now на Литрес, как на ридере».
- **`test/readme.test.mjs`** looks up each of the English guide's names from the card in `STRINGS.en`, and wants the Russian entry of the same key in bold in the Russian guide. It leaves out a period or a colon at an entry's end, so it also finds **On the reader** and **Shelf**, which today's check misses. "Finished" has two keys, and either will do. The titles from `device.json` still have to be there in English. It also fails on an English text of the card left in the Russian guide, other than those titles.
- `DETAILS.md` names only the reader's lists, so it stays as it is.

### 9. The version

1.0.0, the next MAJOR after `prepare-release`'s 0.14.0. "Plugin versions" says that the first public release ships as 1.0.0, and the developer wants the Russian card in it. `prepare-release` stays at 0.14.0 for that reason: the version check takes only the next version after `main`'s.

So the release gate runs at this change's commit. Its production and real-reader checks are group 8 of `prepare-release`'s tasks.

### 10. What the texts say about the session

On 2026-12-23 the developer decided that the plugin's texts don't say how long a session lasts on Litres. That goes for the card and for both guides. `DETAILS.md` never said it.

- **The card**, when sign-out can't reach Litres: "Signed out on this reader." In 0.14.0, two more sentences followed: "The session may stay active on Litres for up to a year. Litres support can end it sooner." The message stays apart from "Signed out.", which means that Litres ended the session too.
- **The guides** lose the section "How long you stay signed in" («Сколько действует вход»): the 20 sessions per account, the year without renewal, and the advice to open the card now and then. No link leads to it.
- **"Signing out"** keeps what a user can do about the session, without its length. The last paragraph becomes:

> If Litres can't be reached when you sign out, the plugin still forgets the session, and the card says that you are signed out on this reader. You can't end the session from your Litres account: its list of devices may show the reader as an unknown device, but removing it there doesn't sign the reader out. Litres support can end it by ending all of your account's sessions, which signs you out everywhere.

> Если при выходе связаться с Литрес не удастся, плагин всё равно забудет сеанс, а карточка сообщит, что вы вышли из аккаунта на этом ридере. Завершить сеанс в аккаунте Литрес нельзя: в списке устройств ридер может значиться как неизвестное устройство, но если удалить его оттуда, ридер из аккаунта не выйдет. Завершить сеанс может поддержка Литрес, закрыв все сеансы вашего аккаунта: тогда вы выйдете из него на всех устройствах.

Task 8.3 of `prepare-release` still settles the clause on the list of devices.

On the same day the developer decided that the card's messages about a session don't mention the SD card, and are shorter:

| Key | 0.14.0 | Now |
|---|---|---|
| `sessionUnreadable` | Could not read your Litres session from the SD card. | Your Litres session could not be found. |
| `signInNotSaved` | Signed in, but the session could not be saved to the SD card. | Signed in, but the session could not be saved. |
| `signOutNotSaved` | Sign-out failed: the session could not be removed from the SD card. | Sign-out failed: the session could not be removed. |

What the card does stays the same. After `sessionUnreadable` it offers **Try again** and no sign-in, because the session may still be there: a missing session file means signed out, and never brings up this message. `settingsUnreadable` keeps the SD card, since it isn't about the session.

**"Removing"** in the guides still says to sign out on the card first, and gives the reason without the session's file or its state on Litres:

- "Removing the plugin doesn't sign you out." It replaces "Removing the plugin doesn't sign you out: the session's file stays on the SD card, and the session stays active on Litres."
- «Если просто удалить плагин, вы останетесь в аккаунте.» It replaces «Само удаление плагина этого не делает: файл сеанса останется на карте памяти, а сеанс на Литрес — действующим.»

Three checks look for "may stay active" to be absent: two in `test/litres-plugin.test.mjs` and one in `dev/simulator/check.mjs`. With the sentence gone they would pass whatever the card says, so they look for "on this reader" instead.

### 11. Fields that fit a phone

Task 6.4 found that the card was too wide for a phone, in either language and already in 0.14.0: at 375 px it made the page 435 px wide once the library or the API address was on it. CrossPoint's stylesheet makes a plugin's `text` fields as wide as the card, but not `search` and `url` ones, and `size="40"` kept both of ours at 369 px.

The two fields get `width:100%;max-width:23em` in place of `size`: as wide as the card on a phone, and within a few pixels of before on a wide screen. `max-width:100%` alone doesn't help, because the browser leaves a percentage there out when it works out how narrow the card can be.

### 12. Installing by hand

On 2026-12-23 the developer asked for a guide to installing the plugin without Plugin Hub. It is a section of both user guides, "Installing by hand", since they are what people read first, on GitHub and in the plugin's folder. The test that holds the guides together covers it too.

- **What to download:** the ZIP that `prepare-release` attaches to each release. Its folder keeps the name the Hub's own packages use, `litres.crosspoint-plugin`, so the guide has the user rename it to `litres`: the reader takes a plugin's name from its folder, and the Hub looks for an installed plugin by that name.
- **Where to put it:** `/plugins/litres/`. The firmware looks in `/.crosspoint/plugins/`, `/plugins/` and `/.plugins/`, in that order, since 2.0.0. Computers hide the two whose names start with a dot, and the web UI doesn't list them either by default.
- **How:** on a computer, or on the web UI's **File Manager** page for a reader whose card is hard to take out.
- **Afterwards:** the plugin keeps the session and the site outside its folder, so replacing the files by hand resets what an update on the reader resets. The Hub updates a copy it finds in any of the three folders. A copy in `/.crosspoint/plugins/` hides one in `/plugins/`, so the guides say not to install both ways.

## Risks / Trade-offs

- [Litres ends the reader's session, and the user doesn't know why] → The reader shows the sign-in screen and the card offers **Sign in**, as today. The guides no longer explain it.
- [The card is in Russian without being asked] → It happens only where the browser prefers Russian to English. Both guides say so, and say what to change.
- [A Russian card on an English page] → CrossPoint's pages are the firmware's. The Russian guide names their buttons in English, with a translation.
- [A user follows the Russian guide with an English browser] → The names don't match the card. The introduction sends them to the English guide.
- [Russian text is longer, and may not fit a phone] → Rows wrap already. Task 6.4 looks at each state at a phone's width, and found only the fields of §11.
- [The scan misses a text or reports something that isn't one] → It is a rule of thumb. The table's checks and the Russian run of the card cover the rest, and an exception is one line in the test.
- [Other open changes edit the same lines] → Every line of `plugin.js` with a text changes. Whichever change lands second rebases, and adds its texts to the table in both languages.
- [The translation reads badly to a native speaker] → The developer reads the table below before the change is built (task 1.1).

## Migration Plan

- Lands after `prepare-release` and ships as 1.0.0. Nothing on the SD card changes, and the session and the site are kept.
- Archive `prepare-release` first: it creates the `plugin-distribution` spec this change modifies, and until then `openspec validate` notes that archiving this change would be refused.
- Rollback: release a version whose card always uses `en`.

## The card's text

Every text of the card in 0.14.0, with its proposed Russian version. Four differ from 0.14.0 in English, all shortened by §10: `sessionUnreadable`, `signInNotSaved`, `signOutNotSaved` and `signedOutHere`. A script compared the English column with the string literals of `plugin.js` at `d7f1f3c` in both directions. The only differences were the texts that the code joins from pieces, which are whole here. If the English text changes before this is built, `plugin.js` is right and this table follows. The spaces before «%», «КБ» and «МБ» are no-break spaces.

**Account**

| Key | English | Russian |
|---|---|---|
| `notSignedIn` | Not signed in to Litres. | Вход на Литрес не выполнен. |
| `signIn` | Sign in | Войти |
| `startAgain` | Start again | Начать снова |
| `signedInAs` | Signed in as {name}. | Вы вошли как {name}. |
| `signedInUnnamed` | Signed in as your Litres account. | Вы вошли в аккаунт Литрес. |
| `signOut` | Sign out | Выйти |
| `tryAgain` | Try again | Повторить |
| `cancel` | Cancel | Отмена |
| `checkingSession` | Checking your Litres session... | Проверка сеанса Литрес... |
| `checkUnreachable` | Could not check your Litres session: Litres could not be reached. | Не удалось проверить сеанс Литрес: нет связи с сервером. |
| `checkHttp` | Could not check your Litres session: Litres answered with HTTP {status}. | Не удалось проверить сеанс Литрес: сервер ответил кодом HTTP {status}. |
| `sessionUnreadable` | Your Litres session could not be found. | Сеанс Литрес не найден. |
| `settingsUnreadable` | Could not read the plugin's settings from the SD card. | Не удалось прочитать настройки плагина с карты памяти. |
| `noAddress` | The plugin's settings hold no valid API address. Press Restore default below to use Litres' own. | В настройках плагина нет правильного адреса API. Чтобы вернуть адрес Литрес, нажмите «Вернуть стандартный» ниже. |
| `noAddressDev` | The plugin's settings hold no valid API address. Save one below, or press Restore default to use Litres' own. | В настройках плагина нет правильного адреса API. Сохраните адрес ниже или нажмите «Вернуть стандартный», чтобы вернуть адрес Литрес. |
| `wentWrong` | Something went wrong: {error} | Что-то пошло не так: {error} |

**Sign-in**

| Key | English | Russian |
|---|---|---|
| `askingCode` | Asking Litres for a sign-in code... | Запрос кода для входа... |
| `approveLink` | Open {link} on a device where you are signed in to Litres, and approve the code {code}. | Откройте {link} на устройстве, где вы авторизованы на Литрес, и подтвердите код {code}. |
| `approveNoLink` | Go to Litres on a device where you are signed in to Litres, and approve the code {code}. | Откройте Литрес на устройстве, где вы авторизованы, и подтвердите код {code}. |
| `signsInByItself` | This card signs in by itself once you approve. | После подтверждения карточка сама выполнит вход. |
| `signInUnreachable` | Sign-in failed: Litres could not be reached. | Не удалось войти: нет связи с Литрес. |
| `signInRefused` | Sign-in failed: Litres refused the request (HTTP {status}). | Не удалось войти: Литрес отклонил запрос (HTTP {status}). |
| `signInHttp` | Sign-in failed: Litres answered with HTTP {status}. | Не удалось войти: Литрес ответил кодом HTTP {status}. |
| `signInNoSession` | Sign-in failed: Litres sent no session. | Не удалось войти: Литрес не передал данные сеанса. |
| `signInNotSaved` | Signed in, but the session could not be saved. | Вход выполнен, но сохранить сеанс не удалось. |
| `codeExpired` | The code expired before it was approved. | Срок действия кода истёк до подтверждения. |
| `signInDenied` | Sign-in was denied on Litres. | Вход отклонён на Литрес. |
| `codeRefused` | Litres no longer accepts this code. | Литрес больше не принимает этот код. |

**Sign-out**

| Key | English | Russian |
|---|---|---|
| `signingOut` | Signing out... | Выход из аккаунта... |
| `signOutNotSaved` | Sign-out failed: the session could not be removed. | Не удалось выйти: сеанс не удалён. |
| `signedOut` | Signed out. | Вы вышли из аккаунта. |
| `signedOutHere` | Signed out on this reader. | Вы вышли из аккаунта на этом ридере. |

**Litres site and API address**

| Key | English | Russian |
|---|---|---|
| `siteHeading` | Litres site | Сайт Литрес |
| `siteHelp` | The Litres site you use. It decides the catalog and the language of authors' names, on this page and on the reader, and so the names of the books you download. Choose it before you download. | Сайт Литрес, которым вы пользуетесь. От него зависят каталог и язык, на котором пишутся имена авторов, — на этой странице и на ридере, а значит, и имена файлов скачанных книг. Выберите сайт до того, как начнёте скачивать книги. |
| `siteNotSaved` | Could not save your Litres site: {error} | Не удалось сохранить сайт Литрес: {error} |
| `siteNotInSettings` | Could not save {site} in the plugin's settings: {error}. This page tries again the next time it opens. | Не удалось сохранить {site} в настройках плагина: {error}. Эта страница попробует ещё раз, когда вы её снова откроете. |
| `siteChanged` | Books already on the reader keep the names they got on {site}, so this page won't mark them as on the reader, and sending one again makes a second copy and uses another download. | Книги, которые уже есть на ридере, сохраняют имена, данные на {site}. Поэтому на этой странице у них не будет пометки «На ридере», а при повторной отправке появится вторая копия и израсходуется ещё одно скачивание. |
| `siteRestored` | Restored your Litres site, {site}, after a plugin update set it back to {old}. | Ваш сайт Литрес, {site}, восстановлен: обновление плагина сбросило его на {old}. |
| `siteNotRestored` | Could not restore your Litres site, {site}, after a plugin update set it back to {old}: {error} | Обновление плагина сбросило сайт Литрес на {old}, и вернуть {site} не удалось: {error} |
| `apiHeading` | API address | Адрес API |
| `apiHelp` | Where the plugin sends its Litres requests, on this page and on the reader. Moving to or from a test server signs you out. | Адрес, на который плагин отправляет запросы к Литрес с этой страницы и с ридера. При переходе на тестовый сервер или обратно вы выйдете из аккаунта. |
| `save` | Save | Сохранить |
| `restoreDefault` | Restore default | Вернуть стандартный |
| `testServer` | This plugin is using a test server at {address}, not Litres. | Плагин работает не с Литрес, а с тестовым сервером: {address}. |
| `addressInvalid` | Enter an absolute address that starts with http:// or https://. | Введите полный адрес, который начинается с http:// или https://. |
| `addressNotSaved` | Could not save the address: {error} | Не удалось сохранить адрес: {error} |
| `saved` | Saved. | Сохранено. |
| `savedSignIn` | Saved. Sign in again to use the new address. | Сохранено. Чтобы работать с новым адресом, войдите снова. |

**Library**

| Key | English | Russian |
|---|---|---|
| `yourBooks` | Your books | Ваши книги |
| `libraryOffer` | Every text book in your Litres library but the archived ones, to search and to send to this reader. | Здесь все текстовые книги вашей библиотеки на Литрес, кроме архивных. Книги можно искать и отправлять на этот ридер. |
| `showBooks` | Show my books | Показать мои книги |
| `loadingBooks` | Loading your books... | Загрузка книг... |
| `loadingSoFar` | Loading your books: {n} so far... | Загрузка книг: уже {n}... |
| `loadingRead` | Loading what you've read... | Загрузка прогресса чтения... |
| `booksNotLoaded` | Your books could not be loaded from Litres. | Не удалось загрузить книги с Литрес. |
| `noBooks` | Your Litres library has no text books yet. | В вашей библиотеке на Литрес пока нет текстовых книг. |
| `refresh` | Refresh | Обновить |
| `sendCost` | Each send uses one of the book's downloads on Litres. | Каждая отправка расходует одно из скачиваний книги на Литрес. |
| `searchHint` | Search by title or author | Поиск по названию или автору |
| `shelf` | Shelf: | Полка: |
| `shelfAll` | All | Все |
| `shelfReading` | Reading now | Читаю сейчас |
| `shelfUnread` | Not started | Не начатые |
| `shelfFinished` | Finished | Прочитанные |
| `sort` | Sort: | Сортировка: |
| `sortAcquired` | Recently acquired | Недавно полученные |
| `sortRead` | Recently read | Недавно читали |
| `sortTitle` | Title | Название |
| `sortAuthor` | Author | Автор |
| `showMore` | Show more | Показать ещё |
| `count` | one: {n} book.<br>other: {n} books. | one: {n} книга.<br>few: {n} книги.<br>many: {n} книг.<br>other: {n} книги. |
| `matches` | one: {found} of {n} book match.<br>other: {found} of {n} books match. | one: Найдено: {found} из {n} книги.<br>few: Найдено: {found} из {n} книг.<br>many: Найдено: {found} из {n} книг.<br>other: Найдено: {found} из {n} книги. |
| `noMatch` | No book matches your search. | Ничего не найдено. |
| `emptyShelf` | No books on this shelf. | На этой полке нет книг. |

**Rows and sending**

| Key | English | Russian |
|---|---|---|
| `untitled` | Untitled | Без названия |
| `seriesBook` | {series}, book {n} | {series}, книга {n} |
| `finished` | Finished | Прочитана |
| `percentRead` | {percent}% read | Прочитано {percent} % |
| `onReader` | On the reader. | На ридере. |
| `notEpub` | Not available as EPUB | Недоступна в EPUB |
| `drmProtected` | DRM-protected | Защищена DRM |
| `noFile` | No file yet | Файла пока нет |
| `notYours` | Not your own book | Не ваша книга |
| `send` | Send | Отправить |
| `sendAgainCost` | Already on the reader. Sending it again uses another download. | Уже на ридере. Повторная отправка израсходует ещё одно скачивание. |
| `sendAgain` | Send again | Отправить снова |
| `waiting` | Waiting to send... | Ожидает отправки... |
| `sending` | Sending to the reader... | Отправка на ридер... |
| `sendUnreachable` | Sending failed: Litres could not be reached. | Не удалось отправить: нет связи с Литрес. |
| `sendUsedUp` | Sending failed: the book's downloads on Litres are used up. | Не удалось отправить: скачивания этой книги на Литрес закончились. |
| `sendRefused` | Sending failed: Litres refused the download (HTTP {status}). | Не удалось отправить: Литрес отказал в загрузке (HTTP {status}). |
| `sendNoLink` | Sending failed: Litres sent no link to the file. | Не удалось отправить: Литрес не передал ссылку на файл. |
| `sendNotSaved` | Sending failed: the file could not be saved. A copy already on the reader stays as it was. | Не удалось отправить: файл не сохранён. Если на ридере уже есть копия, она не изменилась. |

**Details**

| Key | English | Russian |
|---|---|---|
| `details` | Details | Подробнее |
| `hideDetails` | Hide details | Скрыть |
| `loadingDetails` | Loading details... | Загрузка сведений... |
| `detailsNotLoaded` | Couldn't load the details from Litres. | Не удалось загрузить сведения с Литрес. |
| `genres` | Genres: {genres} | Жанры: {genres} |
| `written` | Written: {year} | Год написания: {year} |
| `epubFile` | EPUB file: {size} | Файл EPUB: {size} |
| `noEpubFile` | No EPUB file | Файла EPUB нет |
| `kilobytes` | {size} KB | {size} КБ |
| `megabytes` | {size} MB | {size} МБ |
