# Spec Delta

## Purpose

Which language the plugin's card in the CrossPoint web UI speaks, what it leaves as it is, how it writes numbers and errors in Russian, and what keeps a text from shipping without its translation.

## ADDED Requirements

### Requirement: Language from the browser
The card SHALL show its text in Russian or in English, whichever comes first among the preferred languages the browser tells the page, and in English when neither is among them. It SHALL NOT ask the reader or Litres for a language, and SHALL offer no setting for it.

#### Scenario: Browser in Russian
- **WHEN** the browser prefers `ru-RU`, then `en-US`
- **THEN** the card is in Russian

#### Scenario: English before Russian
- **WHEN** the browser prefers `en-GB`, then `ru-RU`
- **THEN** the card is in English

#### Scenario: Another language before Russian
- **WHEN** the browser prefers `kk-KZ`, then `ru`, then `en`, and tells the page all three
- **THEN** the card is in Russian

#### Scenario: Browser that tells only the first language
- **WHEN** Safari prefers `kk-KZ`, then `ru`, and tells the page only the first
- **THEN** the card is in English

#### Scenario: Neither language
- **WHEN** the browser prefers `pl-PL` alone
- **THEN** the card is in English

#### Scenario: Reader and Litres site in another language
- **WHEN** the browser prefers Russian, the reader's interface is in English and the Litres site is litres.com
- **THEN** the card is in Russian, and has sent no request to find that out

### Requirement: The whole card in its language
Every heading, label, button, hint and message the plugin writes on the card SHALL be in the card's language. The plugin's name, Litres, SHALL stay the same in both, and so SHALL what Litres gives, such as titles, authors, series, genres and annotations, along with site names, addresses, and the names EPUB, DRM, API and HTTP. The Russian card SHALL be marked as Russian for the browser, since CrossPoint's page names no language.

#### Scenario: Russian card
- **WHEN** a user whose browser prefers Russian signs in, loads the library, searches it, opens a book's details, sends a book, changes the site and signs out
- **THEN** each text the card shows on the way is in Russian, other than what stays the same in both languages

#### Scenario: Books from Litres
- **WHEN** the card is in Russian, and Litres gives a book's title or its author's name in English
- **THEN** the row shows them in English, as Litres gives them

#### Scenario: Screen reader
- **WHEN** a screen reader reads the Russian card
- **THEN** the card's element says that its language is Russian

### Requirement: English names in the other specifications
Other specifications name the card's buttons, shelves and messages by their English text. In Russian, the card SHALL show that text's translation in its place, and SHALL do the same thing.

#### Scenario: Finished book in Russian
- **WHEN** the card is in Russian and Litres counts a book as finished
- **THEN** its row says «Прочитана», where the English card says "Finished", and shows no percent

#### Scenario: Same requests in both languages
- **WHEN** a user takes the same steps on the card in Russian and in English
- **THEN** Litres and the reader get the same requests, and the SD card ends up with the same files

### Requirement: Numbers in Russian
In Russian, the card SHALL put the noun after a count in the form that count takes, write a size with a decimal comma and the units «КБ» and «МБ», and keep a number on one line with its unit or percent sign. In English, it SHALL write a decimal point, and KB and MB.

#### Scenario: Count of books
- **WHEN** the card is in Russian and the chosen shelf holds 1, 3, 12, 21 or 141 books
- **THEN** the card says «1 книга», «3 книги», «12 книг», «21 книга» or «141 книга»

#### Scenario: Books found
- **WHEN** the card is in Russian and a search finds 3 of the 12 books on a shelf
- **THEN** the card says «Найдено: 3 из 12 книг.»

#### Scenario: File size
- **WHEN** a book's EPUB file takes 1,572,864 bytes
- **THEN** its details say «1,5 МБ» in Russian and "1.5 MB" in English

#### Scenario: Progress
- **WHEN** the card is in Russian and the user has read 43% of a book
- **THEN** its row says «Прочитано 43 %», and the number and the percent sign stay on one line

### Requirement: Errors keep their technical part
A message about a failure SHALL say in the card's language what failed. An HTTP status in it SHALL stay a number after "HTTP", and text from the device SHALL follow as the device gave it, so that a user can look it up or report it. The card SHALL NOT show the text of an error from Litres.

#### Scenario: HTTP status
- **WHEN** the card is in Russian and Litres refuses the request for a sign-in code with HTTP 500
- **THEN** the card says in Russian that sign-in failed, with "HTTP 500" in the message

#### Scenario: Text from the device
- **WHEN** the card is in Russian and the device refuses to save the chosen site with `/api/plugin-fs 500: SD card write failed`
- **THEN** the card says in Russian that the site couldn't be saved, and ends the message with that text unchanged

#### Scenario: Text from Litres
- **WHEN** Litres refuses a book's file link with an error that has a title and a detail
- **THEN** the card gives its own reason in its own language, and neither the title nor the detail

### Requirement: No text without its translation
The tests SHALL fail when a text of the card is in only one of the two languages, when its translation leaves out or adds a value such as a status or a name, when a count lacks a form its language needs, or when the card has text of its own outside the translated ones.

#### Scenario: Text in English only
- **WHEN** a change adds a message to the card in English and no Russian version
- **THEN** the tests fail and name the message

#### Scenario: Value left out
- **WHEN** the Russian version of a message drops the HTTP status that the English one has
- **THEN** the tests fail and name the message

#### Scenario: Plural form left out
- **WHEN** the Russian count of books has no form for 12
- **THEN** the tests fail and name the count

#### Scenario: Text past the translations
- **WHEN** a change writes a new button's label straight into the card's markup
- **THEN** the tests fail and name the label

### Requirement: Card's language explained in the guides
Both guides SHALL say that the card is in Russian when the browser prefers Russian to English and in English otherwise, that the browser's language settings change it, and that in Safari Russian has to come first. The Russian guide SHALL also say that the reader's lists have English names, and which of the card's shelves goes with Reading now and which with Finished.

#### Scenario: Card in the other language
- **WHEN** a user finds the card in a language they don't want
- **THEN** either guide says why, and what to change

#### Scenario: From the reader to the card
- **WHEN** a user reading `README.ru.md` looks on the card for the books of the reader's Finished list
- **THEN** the guide says that the shelf for that list is «Прочитанные»
