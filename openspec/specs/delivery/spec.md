# delivery Specification

## Purpose
Coordinate a change from requirements through human approval, isolated development, independent review and archival while keeping the original repository untouched until explicit merge.

## Requirements

### Requirement: Approval
The system SHALL clarify requirements in rounds and require human approval of validated OpenSpec artifacts.
#### Scenario: Drift
- **WHEN** approved specs change before implementation
- **THEN** block implementation pending renewed approval

### Requirement: Isolated execution
The system SHALL schedule tasks with dependencies in isolated worktrees and record test evidence.
#### Scenario: Failing verification
- **WHEN** verification fails
- **THEN** prevent completion and retain diagnostic evidence

### Requirement: Independent reviews
The system SHALL separate standards and spec reviews and gate archive on acceptance.
#### Scenario: Blocking issue
- **WHEN** either reviewer rejects the diff
- **THEN** prevent archive and allow fixes
