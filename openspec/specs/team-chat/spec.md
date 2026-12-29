# team-chat Specification

## Purpose
Give local software teams a shared conversation space where named agents can answer questions, collaborate across CLI providers and expose their actual execution state.

## Requirements

### Requirement: Collaborative rooms
The application SHALL persist project channels, private conversations, threads, member profiles and activity.
#### Scenario: Addressed message
- **WHEN** a member is mentioned
- **THEN** route the message to that member and show its real completion or failure
#### Scenario: Observe team
- **WHEN** the user opens the office
- **THEN** display each member and current activity

### Requirement: CLI adapters
The application SHALL support Codex, Claude, DSH and Pi.
#### Scenario: Missing provider
- **WHEN** a command fails
- **THEN** display an actionable error without inventing a response
