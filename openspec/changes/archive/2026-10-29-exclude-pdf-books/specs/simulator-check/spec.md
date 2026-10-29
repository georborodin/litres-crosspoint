## ADDED Requirements

### Requirement: The reader's book types in the scripted check
The scripted check's reader-lists step SHALL pass only when each list request the reader sends carries `art_types=0` and `art_types=24`, in that order, and no `art_groups`, as `litres/device.json` asks for them.

#### Scenario: Lists filtered to the two types
- **WHEN** the check opens Recent, pages it to page 2 and back, and opens each other list
- **THEN** that step passes only when every one of those requests carries both `art_types` values, 0 first, and no `art_groups`

#### Scenario: Lists asked for text books
- **WHEN** the check runs with a plugin copy whose `device.json` still asks for its lists with `art_groups=1`
- **THEN** the reader-lists step fails, naming the lists that were asked for without the two types
