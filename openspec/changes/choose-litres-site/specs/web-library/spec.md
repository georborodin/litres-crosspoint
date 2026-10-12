# Spec Delta

## ADDED Requirements

### Requirement: Library dropped on another site
Choosing another Litres site on the card SHALL drop the loaded library, so it is never shown with another site's names, and SHALL keep the session. The card SHALL then offer to load the library again, and that load SHALL ask Litres for the newly chosen site.

#### Scenario: Another site chosen
- **WHEN** a signed-in user loads the library and then chooses litres.com instead of litres.ru
- **THEN** the library is no longer shown, the user stays signed in, and the card offers to load the library

#### Scenario: Loading after the switch
- **WHEN** the user loads the library after choosing litres.com
- **THEN** every list request of that load carries `Client-Host: litres.com`, and each book shows its author's name as Litres gives it for litres.com

#### Scenario: Same site chosen again
- **WHEN** the user chooses the site that is already chosen
- **THEN** the loaded library stays as it is

### Requirement: Warning on another site
When the user chooses another Litres site, the card SHALL say that books already on the reader keep the file names they got under the previous site, so the card no longer marks them as on the reader, and that sending one again makes a second copy and uses another download.

#### Scenario: Another site chosen
- **WHEN** the user chooses litres.com instead of litres.ru
- **THEN** the card shows that warning next to the setting

#### Scenario: Same site chosen again
- **WHEN** the user chooses the site that is already chosen
- **THEN** the card shows no warning
