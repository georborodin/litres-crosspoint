# Litres for CrossPoint

An unofficial plugin that connects a CrossPoint reader to your [Litres](https://www.litres.ru)
account. It isn't an official Litres product.

This release shows your Litres books on the reader in four lists, and downloads the one
you select as an EPUB file.

> **Sign-in doesn't work with Litres yet.** Litres has to register the plugin as an app
> before it can sign anyone in. Until then the plugin uses a placeholder that Litres
> refuses, so sign-in only works against a test server (see [API address](#api-address)).

## What it does

- Signs the reader in to your Litres account with a short code that you approve on Litres.
  You never type your Litres password into the plugin, so it works however you sign in to
  Litres, including with VK ID, Yandex ID or Sber ID.
- On the reader, shows your text books in four lists: **Recent**, **Reading now**,
  **Finished** and **Archive**, 16 books each. Audiobooks aren't listed.
- Selecting a book downloads it as an EPUB file into the `/Litres` folder on the SD card.
- On the plugin's card in the CrossPoint web UI, shows who is signed in and lets you sign
  in, sign out and change the API address.

The reader needs Wi-Fi for all of this.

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
   reader signs in by itself and shows the four lists.

If you deny the request on Litres, press Back on the reader. Otherwise the reader keeps
waiting until the code expires, which takes up to 15 minutes. Back takes you to a screen
that says you're not signed in, where **Sign in** gets you a new code.

### In the web UI

Open the Litres card on the Settings page of the CrossPoint web UI and press **Sign in**.
The card shows a code and a link. Open the link, approve the code on Litres, and the card
shows who is signed in.

## Your books

Once you're signed in, opening the plugin offers four lists of your text books:

- **Recent**: the books you got most recently. Books you moved to the archive on Litres
  are in Archive instead.
- **Reading now**: the books you've started and not finished, the most recently read first.
- **Finished**: the books you've finished, the most recently read first.
- **Archive**: the books you moved to the archive on Litres, the most recently archived
  first.

Each list shows its first 16 books. Back from a list returns to the four lists.

## Downloading books

Select a book in any list to download it. The reader saves it as an EPUB file in the
`/Litres` folder on the SD card, which it creates the first time, and says when the
download is complete. Open the book from **Browse Files** on the home screen, in the
Litres folder.

Each file is named after the book's author and title, such as
**Leo Tolstoy - War and Peace.epub**. Characters a file name can't hold, such as `?` or
`:`, become `_`, and a long name is shortened to fit the SD card.

**Every download uses one of the book's downloads on Litres**, which limits how many
times you can download each book. That includes downloading a book again, a download you
cancel, and one that fails halfway. The reader doesn't check whether a book is already on
the SD card: selecting it again downloads it again and replaces the file.

If Litres refuses a download, for example because the book's downloads are used up, the
reader says "Download failed". A copy already on the SD card stays as it was, and you stay
signed in.

## Russian titles

The reader's menus use a built-in font that has no Cyrillic letters, so Russian titles
and file names show as boxes in the lists and in Browse Files. To see them, install
an SD-card font that covers Cyrillic and choose it under **Settings → Reader → Font
Family**. The font needs the 8, 10 and 12 pt sizes the menus use, besides the sizes you
read in. CrossPoint's [font guide](https://github.com/crosspoint-reader/crosspoint-reader/blob/develop/docs/sd-card-fonts.md#non-latin-scripts-fallback-in-the-user-interface)
explains how.

The books themselves read fine with the reader's built-in fonts.

## Known gaps

- Each list shows only its first 16 books, and the reader has no search.
- PDF books appear in the lists, because Litres counts them as text books, but they can't
  be downloaded as EPUB. Selecting one uses up one of its downloads and then fails.
- DRM-protected books appear in the lists but can't be downloaded: selecting one says
  "Download failed".

## Signing out

Press **Sign out** on the Litres card in the web UI. This ends the session on Litres and
signs out the reader as well. The reader itself has no sign-out.

If Litres can't be reached at that moment, the plugin still forgets the session, and the
card warns you that the session may stay active on Litres. To end it there, revoke the
device in your Litres account, in the list of devices signed in to it. Revoking it there
is also how you sign the reader out when the web UI isn't at hand: the reader then asks
you to sign in again.

## API address

The **API address** setting on the card decides which Litres API the plugin uses, on the
reader and in the web UI alike. It is `https://api.litres.ru/foundation/api`, Litres
itself, unless you change it. Change it only to try the plugin against a test server.

- Saving a different address signs you out, because a session from one server is no use
  on another.
- **Restore default** puts Litres' own address back.
- The setting lives in `config.json` in the plugin's folder, so updating the plugin resets
  it to the default. If you pointed the plugin at a test server, set the address again
  after each update.
