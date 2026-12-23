# Litres for CrossPoint

[По-русски](README.ru.md)

A plugin that connects a CrossPoint reader to your [Litres](https://www.litres.ru) account.

This release shows your Litres books on the reader in three lists, and downloads the one
you select as an EPUB file. In the CrossPoint web UI, it shows your whole library with
covers and how far you've read, sorts it onto shelves, lets you search it and see a book's
details, and sends any book you choose to the reader.

## Installing

Litres installs from CrossPoint's **Plugin Hub**, which installs and updates plugins over
Wi-Fi. First check that your reader has [what plugins need](#what-you-need). You can also
[install it by hand](#installing-by-hand).

On the reader:

1. On the home screen, open **Plugins**, then **Plugin Hub**. The first time, the reader
   offers to install the Hub itself: choose **Install**, then open **Plugin Hub** again.
2. The first time, the reader says that the CrossPoint developers haven't vetted these
   community plugins: choose **Continue**.
3. Select **Litres**, then **Install**. Litres is then under **Plugins** on the home screen,
   and its card is on the **Plugins** page of the CrossPoint web UI.

If **Plugins** doesn't offer Plugin Hub, somebody chose to hide it. On the reader, set
**Settings → Connectivity → Plugins** to **Enabled** again to bring it back.

Once the reader has Plugin Hub, you can also install Litres in the web UI: on the
**Plugins** page, find the Plugin Hub card and press **Install** next to **Litres**.

### Installing by hand

To install Litres without Plugin Hub, copy its files to the reader's SD card yourself:

1. On a computer, open the plugin's
   [latest release](https://github.com/georborodin/litres-crosspoint/releases/latest). Under
   **Assets**, download the ZIP file named after the plugin, such as
   **litres-1.0.0.crosspoint-plugin.zip**. The files called **Source code** hold the whole
   project, not the plugin.
2. Unpack the ZIP file, and rename the folder in it from `litres.crosspoint-plugin` to
   `litres`.
3. Put the SD card into the computer. At the top level of the card, create a folder named
   `plugins` if there isn't one, and copy the `litres` folder into it. The plugin's files are
   then in `/plugins/litres` on the card.
4. Put the card back into the reader and open **Plugins** on the home screen: **Litres** is
   there. If the home screen has no **Plugins**, [turn plugins on](#what-you-need).

Without a card reader, you can do step 3 in the CrossPoint web UI. Open its **File Manager**
page, create the `plugins` folder with **New Folder**, open it, and create `litres` in it the
same way. Then open `litres`, press **Upload**, and choose all the files in the folder you
unpacked.

To update by hand, replace the files in the plugin's folder with those of the newer release.
You stay signed in, and the Litres site goes back to litres.ru until you next open the Litres
card. If you get Plugin Hub later, it finds this copy and updates it in the same folder. Don't
copy Litres by hand if it's already installed from Plugin Hub: the reader would keep using
the Hub's copy.

### Updating

When a newer version is out, Plugin Hub offers **Update** for Litres, on the reader and on
its card in the web UI. Both keep you signed in, because the session is kept outside the
plugin's folder. They differ in one thing: updating on the reader sets the Litres site back
to litres.ru until you next open the Litres card, and updating in the web UI keeps the site
(see [Your Litres site](#your-litres-site)).

### Removing

**Sign out on the Litres card first.** Removing the plugin doesn't sign you out. Then, on
the reader, open **Plugins** and hold the button that opens Litres for a second, or press
**Remove** next to Litres on the Plugin Hub card. The books you downloaded stay on the SD
card.

## What it does

- Signs the reader in to your Litres account with a short code that you approve on Litres.
  You never type your Litres password into the plugin, so it works however you sign in to
  Litres, including with VK ID, Yandex ID or Sber ID.
- On the reader, shows your text books in three lists: **Recent**, **Reading now** and
  **Finished**, 16 books a page. The lists hold books in Litres' own format and EPUB books,
  the two kinds Litres delivers as EPUB files, so audiobooks and PDF books aren't listed.
- Selecting a book downloads it as an EPUB file into the `/Litres` folder on the SD card.
- On the plugin's card in the CrossPoint web UI, shows who is signed in and lets you sign
  in, sign out and choose your Litres site.
- On the same card, lists every text book in your Litres library but the archived ones,
  with its cover, series and progress. It sorts them onto shelves, searches them, shows a
  book's details, and sends the book you choose to the reader.

The reader needs Wi-Fi for all of this.

The card is in Russian when your browser prefers Russian to English, and in English
otherwise. To change it, change the order of languages in your browser's settings, or in
your phone's. Safari tells pages only your first language, so there Russian has to come
first. This guide gives the card's names in English, and the [Russian guide](README.ru.md)
gives them in Russian. The three lists on the reader have English names either way.

## What you need

- **CrossPoint 2.0.0 or later** on the reader. To see which version it runs, open
  **Settings → System → About** on the reader, or the home page of the CrossPoint web UI.
  Releases before 2.0.0 have no plugins at all: the reader shows no **Plugins** on the home
  screen, and the web UI no Litres card. Update the reader's firmware first.
- **Plugins turned on.** If the home screen has no **Plugins**, set **Settings →
  Connectivity → Plugins** to **Enabled**. A reader set up from scratch has plugins off. One
  updated from an earlier firmware with a plugin on the SD card keeps them on.

## Signing in

The reader and the web UI share one sign-in: signing in or out on either one applies to
both.

### On the reader

1. On the home screen, open **Plugins**, then **Litres**. If the reader isn't connected
   to Wi-Fi, it asks you to pick a network first.
2. The reader shows a code, a link and a QR code straight away. Scan the QR code with your
   phone: it opens Litres' approval page with the code already filled in. Or open the link
   on any device and type the code.
3. Approve the request on Litres. You need to be signed in to Litres on that device. The
   reader signs in by itself and shows the three lists.

If you deny the request on Litres, press Back on the reader. Otherwise the reader keeps
waiting until the code expires, which takes up to 15 minutes. Back takes you to a screen
that says you're not signed in, where **Sign in** gets you a new code.

### In the web UI

Open the Litres card on the **Plugins** page of the CrossPoint web UI and press **Sign in**.
The card shows a code and a link. Open the link, approve the code on Litres, and the card
shows who is signed in.

## Your Litres site

Litres runs several sites, each with its own catalog: litres.ru, litres.com, litres.pl,
litres.az, litres.uz and litres-tr.com. Choose the one you use under **Litres site** on the
Litres card in the web UI. The choice applies on the card and on the reader alike, and the
plugin then talks to that site's own API address, such as
`https://api.litres.com/foundation/api` for litres.com. Unless you choose another, the site
is litres.ru, at `https://api.litres.ru/foundation/api`.

The site decides your catalog, and the language of authors' names where Litres has them
translated: litres.com, for example, gives them in English. Titles stay as they are. A
downloaded book's file is named after its author, so the site decides the names of the files
too: choose it before you download books.

Choosing another site keeps you signed in, and **Show my books** then loads your books from
the new site. Books already on the reader keep the names they got under the old site. So the
card no longer marks them as on the reader, and sending one again makes a second copy and
uses another of the book's downloads.

Updating the plugin on the reader sets the site back to litres.ru, because it replaces the
plugin's `config.json`, where the reader reads the site. The card keeps your choice and puts
it back the next time you open it, and says so. Until then the reader uses litres.ru, so
open the card after such an update before you download books on the reader. Updating from the
Plugin Hub card in the web UI keeps `config.json`, and the site with it.

## Your books

Once you're signed in, opening the plugin offers three lists of your text books:

- **Recent**: the books you got most recently.
- **Reading now**: the books you've started and not finished, the most recently read first.
- **Finished**: the books you've finished, the most recently read first.

Books you moved to the archive on Litres don't show in the plugin: not in any of the
three lists, Reading now and Finished included, and not on the web UI card. Litres leaves
them out of all three lists, so a book you're reading leaves Reading now once you archive
it. To get a book back, take it out of the archive on Litres. It shows again the next time
you open a list, or load your books on the card.

The lists hold your books in Litres' own format and your EPUB books, the two kinds Litres
delivers as EPUB files. PDF books and audiobooks aren't listed on the reader. The web UI
card's library lists your PDF books too, marked **Not available as EPUB** (see
[Books the card can't send](#books-the-card-cant-send)).

Each list shows 16 books a page. While more books follow, **Next Page** comes after them,
and from the second page on, **Previous Page** comes before them. Back from a list returns
to the three lists.

The reader asks Litres for one page at a time. If a list changes while you page through
it, for example when you buy a book, or read one on another device and it moves to the top
of Reading now, a book can show up twice or be skipped where two pages meet. Back to the
three lists and opening the list again starts it from its first page.

## Downloading books

Select a book in any list to download it. The reader saves it as an EPUB file in the
`/Litres` folder on the SD card, which it creates the first time, and says when the
download is complete. The book shows in **Library** on the home screen the next time you
open Library, and in **Browse Files**, in the Litres folder.

If Library doesn't list a book that is on the SD card, refresh it: open Library, move down
to any book, hold the button that opens it, and choose **Refresh library**. Holding the
button while the tabs at the top are selected reverses the sort instead. On a touch screen,
tap the refresh button at the top.

Each file is named after the book's author and title, such as
**Leo Tolstoy - War and Peace.epub**. The author's name is the one the Litres site you chose
gives (see [Your Litres site](#your-litres-site)), so a book downloaded under another site can
get another name. Characters a file name can't hold, such as `?` or `:`, become `_`, and a
long name is shortened to fit the SD card.

**Every download uses one of the book's downloads on Litres**, which limits how many
times you can download each book. That includes downloading a book again, a download you
cancel, and one that fails halfway. The reader doesn't check whether a book is already on
the SD card: selecting it again downloads it again and replaces the file.

If Litres refuses a download, for example because the book's downloads are used up, the
reader says "Download failed", and from CrossPoint 2.1.0 on also the HTTP status Litres
answered with. A copy already on the SD card stays as it was, and you stay signed in.

## Your whole library in the web UI

The reader's lists show 16 books a page and can't search. The Litres card in the
CrossPoint web UI lists all your text books on one page instead, PDF books included,
searches them, and sends the ones it can to the reader. Like the reader, it leaves out the
books you moved to the archive on Litres.

1. On the reader, open **File Transfer**, then open the CrossPoint web UI in your browser at
   the address the reader shows. The Litres card is on the **Plugins** page. Use a Wi-Fi
   network you trust: anyone else on it can open the web UI too.
2. Once the card shows who is signed in, press **Show my books**. The card loads your books
   from Litres, 100 at a time, and says how many it has so far. Then it loads your Reading
   now and Finished lists from Litres, to tell what you've read. A large library takes a
   while, because the reader fetches each page itself.
3. To find a book, type part of its title or author in the search box. Case doesn't matter,
   and ё matches е. The search runs in your browser and asks Litres for nothing.

Each book shows its cover, its title and author. Under the title come the book's series,
with its number there when it has one, and how far you've read it: "43% read", or
"Finished". **Refresh** loads the library again.

The browser loads the covers from Litres itself, not through the reader, and without your
Litres session or the reader's address. So covers show only when the browser has internet
access. While your phone or computer is joined to the reader's own hotspot, it may have
none: the books then show without covers, and everything else works as usual.

A book whose file is already on the reader says **On the reader**. The card looks for the
file in the `/Litres` folder, under the name the reader gives the book on your Litres site.
A file you renamed or moved, or one downloaded under another site, doesn't count.

### Shelves and sorting

The **Shelf** menu shows one part of your library at a time, and how many books each part
holds:

- **All**: every book.
- **Reading now**: the books in your Reading now list on Litres, as on the reader.
- **Not started**: the books in neither your Reading now nor your Finished list.
- **Finished**: the books in your Finished list on Litres.

The **Sort** menu puts the books in order:

- **Recently acquired**: the books you got most recently first, as Litres lists them.
- **Recently read**: the books you're reading, the most recently read first, then the books
  you've finished, the same way, then the rest. So a book you finished yesterday comes after
  one you've been reading since last year.
- **Title** and **Author**: alphabetically, numbers by value, so "Volume 2" comes before
  "Volume 10". Author goes by the name as Litres gives it, usually first name first, then
  by title. Books without an author come last.

The search looks at the shelf you chose, and keeps the order. Choosing a shelf or an order
asks Litres for nothing.

### Details

Press **Details** on any book to see its description, its genres, the year it was written
and the size of its EPUB file. The card asks Litres about that book only when you press it,
and **showing details uses none of the book's downloads**. **Hide details** closes them, and
opening them again asks Litres for nothing. If Litres can't be reached, the details say so
and offer **Try again**.

### Sending a book

Press **Send** on a book. The reader saves it as an EPUB file in the `/Litres` folder,
which it creates the first time. The file gets the same name as the reader's own download,
such as **Leo Tolstoy - War and Peace.epub**, so the two never keep two copies of a book.
The book's row says when it is on the reader.

You can press Send on several books in a row. They go one at a time, in order, and leaving
the page stops the ones that haven't started.

**Each send uses one of the book's downloads on Litres**, as a download on the reader does.
So for a book already on the reader, the card asks first: "Already on the reader. Sending it
again uses another download." Press **Send again** to replace the file, or **Cancel**.

If Litres refuses the download, for example because the book's downloads are used up, the
row says so, and you stay signed in. If saving the file fails, the card tries once more
from the same link, which uses no further download. If that fails too, the row says so,
and a copy already on the reader stays as it was.

The reader refuses a file name with two or more dots in a row, which a title such as
"Wait... What" gives. The card saves such a book with each run of dots replaced by `_`, as
**Leo Tolstoy - Wait_ What.epub**. The reader itself can't download it.

### Books the card can't send

Every text book is listed, but some have no Send button and say why instead:

- **Not available as EPUB**: the book is in another format, such as a PDF book.
- **DRM-protected**: the book can't be downloaded as a plain EPUB file, as on the reader.
- **No file yet**: Litres has no file for the book yet, as for a pre-order.
- **Not your own book**: Litres doesn't count the book as yours, for example one you read
  through a subscription.

### Finding sent books on the reader

Sent books show in **Browse Files** right away, in the Litres folder, and in **Library** the
next time you open Library. If Library doesn't list one, choose **Refresh library** as
[Downloading books](#downloading-books) describes.

## Known gaps

- The reader has no search. The web UI card searches all your books (see
  [Your whole library in the web UI](#your-whole-library-in-the-web-ui)).
- DRM-protected books appear in the lists but can't be downloaded: selecting one says
  "Download failed".
- The reader refuses the file name of a title with two or more dots in a row, such as
  "Wait... What". Selecting such a book uses up one of its downloads and then says "Download
  failed". The web UI card can send it.

## Signing out

Press **Sign out** on the Litres card in the web UI. This ends the session on Litres and
signs out the reader as well. The reader itself has no sign-out.

Sign out before you hand the reader or its SD card over to someone else.

If Litres can't be reached when you sign out, the plugin still forgets the session, and the
card says that you are signed out on this reader. You can't end the session from your Litres
account: its list of devices may show the reader as an unknown device, but removing it there
doesn't sign the reader out. Litres support can end it by ending all of your account's
sessions, which signs you out everywhere.

## API address

Changing the API address is for developers trying the plugin against a test server, as
[docs/development.md](../docs/development.md#api-address) explains; if the card says the
plugin is using a test server, **Restore default** takes it back to Litres.
