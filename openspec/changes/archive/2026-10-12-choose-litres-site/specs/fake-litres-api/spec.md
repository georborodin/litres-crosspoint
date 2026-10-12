# Spec Delta

## ADDED Requirements

### Requirement: Site from the Client-Host header
The fake SHALL take the Litres site of each request from its `Client-Host` header. Like production, it SHALL answer a request without the header, or with a host it doesn't know, as it answers for `www.litres.ru`.

#### Scenario: No header
- **WHEN** a client requests the seeded user's books without `Client-Host`
- **THEN** the answer is the same as with `Client-Host: www.litres.ru`

#### Scenario: Host the fake doesn't know
- **WHEN** a client sends `Client-Host: www.litres.com`, a host Litres doesn't have
- **THEN** the fake answers as for `www.litres.ru`

### Requirement: Authors' names by site
For litres.pl, the fake SHALL give each seeded author a name other than the one it gives for litres.ru, in every list it serves and in book details. Titles, and everything else about a book, SHALL be the same for every site.

#### Scenario: Lists for litres.pl
- **WHEN** a client requests the seeded user's books with `Client-Host: litres.pl`
- **THEN** each book's author has its litres.pl name, and each title is the same as for `www.litres.ru`

#### Scenario: Details for litres.pl
- **WHEN** a client requests a book's details with `Client-Host: litres.pl`
- **THEN** the book's persons carry their litres.pl names

#### Scenario: Generated books
- **WHEN** a test adds generated books and requests them with `Client-Host: litres.pl`
- **THEN** their authors have the litres.pl names too

### Requirement: Sites endpoint
`GET /domains` SHALL return the sites the fake knows, without a session, in the success envelope with production's key paths and value types: a list of domains, each with its subdomains. Every host the plugin offers as a Litres site SHALL be among the subdomains.

#### Scenario: Sites requested
- **WHEN** a client requests `GET /domains` without a session
- **THEN** the answer lists domains with their subdomains, and `www.litres.ru`, `litres.com`, `litres.pl`, `litres.az`, `litres.uz` and `litres-tr.com` are each among them
