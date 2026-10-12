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

### Requirement: Requests for a chosen site
The check SHALL send every request to both servers with `Client-Host` set to the plugin's default site, `www.litres.ru`, unless the developer names another of the plugin's six sites for the run. With a site named, it SHALL target that site's API address instead of `https://api.litres.ru/foundation/api`, unless the developer passes another target. It SHALL refuse a site the plugin doesn't offer before contacting any server.

#### Scenario: Default site
- **WHEN** the developer runs the check without naming a site
- **THEN** production's requests go to `https://api.litres.ru/foundation/api`, and every request to both servers carries `Client-Host: www.litres.ru`

#### Scenario: Another site
- **WHEN** the developer names litres.com for a run
- **THEN** production's requests go to `https://api.litres.com/foundation/api`, and every request to both servers carries `Client-Host: litres.com`, the developer's session included

#### Scenario: A site and a target
- **WHEN** the developer names litres.com and passes the fake's base URL as the target
- **THEN** the requests go to that URL and carry `Client-Host: litres.com`

#### Scenario: A site the plugin doesn't offer
- **WHEN** the developer names `litres.de`
- **THEN** the check says it isn't one of the plugin's sites and exits with a non-zero status before contacting any server
