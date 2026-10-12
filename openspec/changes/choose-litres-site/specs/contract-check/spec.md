# Spec Delta

## ADDED Requirements

### Requirement: Coverage of the sites the plugin offers
The check SHALL send `GET /domains` without a session to both servers and compare the responses. It SHALL also confirm that production lists every host the plugin offers as a Litres site among its subdomains, and SHALL report the request as failing otherwise, saying how many of the plugin's sites it found. It SHALL print no host that production lists.

#### Scenario: Every site listed
- **WHEN** production's `/domains` lists each of the plugin's six hosts among its subdomains, and the two responses have the same shape
- **THEN** the request is reported as matching

#### Scenario: A site no longer listed
- **WHEN** production's `/domains` lacks one of the plugin's six hosts
- **THEN** the request is reported as failing with the count of the plugin's sites found, five of six, and the check exits with a non-zero status

#### Scenario: The plugin's list and the check's
- **WHEN** the tests run
- **THEN** they fail if the hosts the check confirms differ from the hosts the web UI card offers
