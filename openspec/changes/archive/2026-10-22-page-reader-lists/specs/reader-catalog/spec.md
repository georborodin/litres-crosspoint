## ADDED Requirements

### Requirement: Pages of 16 books
Each list SHALL show its books 16 at a time, in the list's order, asking Litres for one page at a time. While more of the list's books exist past a page, the reader SHALL offer a next page, which starts right after that page's last book. Past the first page, it SHALL offer a previous page.

#### Scenario: Large library
- **WHEN** a list holds more than 16 of the user's text books
- **THEN** the reader shows the first 16 in that list's order and a next-page control

#### Scenario: Next page
- **WHEN** the user chooses the next page from the first
- **THEN** the reader shows the list's books from the 17th on, at most 16 of them, with a previous-page control, and with a next-page control only if more books follow

#### Scenario: Previous page
- **WHEN** the user chooses the previous page from the second
- **THEN** the reader shows the first 16 books again

#### Scenario: Every book reachable
- **WHEN** the user steps through a list's pages to the last one
- **THEN** each of the list's text books appears once, in the list's order, and the last page offers no next page

#### Scenario: Exactly 16 books
- **WHEN** a list holds exactly 16 text books
- **THEN** the reader shows them with no next-page control

#### Scenario: Audiobooks don't count
- **WHEN** a list mixes text books and audiobooks
- **THEN** each page holds 16 text books, except the last, and a next page appears only when more text books follow

### Requirement: Paging explained in the README
The plugin's README SHALL say that each list shows 16 books a page, with a next page after the books and a previous page before them, and that a book can repeat or be skipped at a page boundary when the list changes while the user pages.

#### Scenario: Reading about the lists
- **WHEN** a user reads the README's part on the reader's lists
- **THEN** it says the lists show 16 books a page, how to reach the next and the previous page, and that a list changing in between can repeat or skip a book at a page boundary

## REMOVED Requirements

### Requirement: At most one page
**Reason**: Litres pages the four lists by page number since 2026-10-22, the way the firmware pages, so each list can offer a next page.
**Migration**: Replaced by "Pages of 16 books". The first page holds the same 16 books as before.
