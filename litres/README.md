# Litres for CrossPoint

An unofficial plugin that connects a CrossPoint reader to your [Litres](https://www.litres.ru)
account. It isn't an official Litres product.

This release signs the reader in to Litres and shows your most recent books. Downloading
books comes in a later release.

> **Sign-in doesn't work with Litres yet.** Litres has to register the plugin as an app
> before it can sign anyone in. Until then the plugin uses a placeholder that Litres
> refuses, so sign-in only works against a test server (see [API address](#api-address)).

## What it does

- Signs the reader in to your Litres account with a short code that you approve on Litres.
  You never type your Litres password into the plugin, so it works however you sign in to
  Litres, including with VK ID, Yandex ID or Sber ID.
- On the reader, lists the 16 text books you got most recently. Audiobooks aren't listed.
  Books can't be downloaded yet: selecting one shows "Download failed".
- On the plugin's card in the CrossPoint web UI, shows who is signed in and lets you sign
  in, sign out and change the API address.

The reader needs Wi-Fi for all of this.

## Signing in

The reader and the web UI share one sign-in: signing in or out on either one applies to
both.

### On the reader

1. On the home screen, open **Plugins**, then **Litres**. If the reader isn't connected
   to Wi-Fi, it asks you to pick a network first.
2. The reader says you're not signed in yet. Press **Sign in**.
3. The reader shows a code, a link and a QR code. Scan the QR code with your phone: it
   opens Litres' approval page with the code already filled in. Or open the link on any
   device and type the code.
4. Approve the request on Litres. You need to be signed in to Litres on that device. The
   reader signs in by itself and shows your books.

If you deny the request on Litres, press Back on the reader. Otherwise the reader keeps
waiting until the code expires, which takes up to 15 minutes.

### In the web UI

Open the Litres card on the Settings page of the CrossPoint web UI and press **Sign in**.
The card shows a code and a link. Open the link, approve the code on Litres, and the card
shows who is signed in.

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
