# Spec Delta

## MODIFIED Requirements

### Requirement: Downloads explained in the README
The plugin's README SHALL say where downloaded books go and how they are named, that the author's name in a file name follows the chosen Litres site, and that every download, including downloading a book again, uses one of the book's downloads on Litres. It SHALL NOT say that Cyrillic titles need an SD-card font, since the oldest supported firmware shows them with its own.

#### Scenario: Reading the README
- **WHEN** a user reads the plugin's README
- **THEN** it names the `/Litres` folder and the file name pattern, says that the author's name follows the chosen Litres site, says that each download uses one of the book's limited downloads, and asks for no font
