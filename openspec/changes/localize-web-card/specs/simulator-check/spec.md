# Spec Delta

## ADDED Requirements

### Requirement: Card's language in the scripted check
The scripted check SHALL set the language of the browser it opens the card in: English in every step that looks for the card's English text, whatever language the computer prefers, and Russian in one step of its own. That step SHALL pass only when the card, served by the simulated reader, is in Russian and its library loads.

#### Scenario: Computer set to Russian
- **WHEN** a developer runs the check on a computer that prefers Russian
- **THEN** each step that looks for the card's English text finds it

#### Scenario: Card in Russian
- **WHEN** the check opens the card in a browser that prefers Russian, signed in, and loads the library
- **THEN** that step passes only when the card says in Russian who is signed in, counts the fake's text books with the right form of «книга», and names its four shelves in Russian with the fake's counts

#### Scenario: Reader steps only
- **WHEN** the developer runs the check with the reader steps only
- **THEN** no browser is opened, in either language
