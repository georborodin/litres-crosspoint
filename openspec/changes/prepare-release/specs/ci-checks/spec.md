# Spec Delta

## MODIFIED Requirements

### Requirement: Only the project's own paths tracked
The checks SHALL fail when a tracked file lies outside the project's top-level folders and files: `.claude/`, `.github/`, `dev/`, `docs/`, `litres/`, `openspec/`, `test/`, `LICENSE`, `README.md`, `catalog.json` and `package.json`. The failure SHALL name the files.

#### Scenario: Stray file at the root
- **WHEN** a pull request adds `notes.md` at the repository root
- **THEN** the tracked-paths check fails and names `notes.md`

#### Scenario: Stray folder
- **WHEN** a pull request adds files under a new top-level folder, such as `scratch/`
- **THEN** the tracked-paths check fails and names the files

#### Scenario: New top-level entry on purpose
- **WHEN** a pull request adds a new top-level file and adds it to the check's list of the project's paths
- **THEN** the tracked-paths check passes
