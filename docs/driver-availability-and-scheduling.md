# Availability and scheduled pickup

## Eligibility before a time is known

Resolve the pickup pin against active service city boundaries. Require exactly one match. The destination may be in another city without a driver network. Match approved service membership, never current GPS radius. Include every active, approved, opted-in driver with an approved vehicle, verified display profile, positive rate, cleared eligibility under the existing dues cap and at least one feasible future start for this journey. Exclude the requester. An ongoing ride does not exclude future free time. Deduplicate by driver. Use one approved primary ambulance per driver for this release.

## Generating selectable starts

| Configurable proposal | Initial value |
|---|---|
| Time zone for weekly rules and display | Asia/Kolkata |
| Rolling calendar | 30 local dates including today |
| Start grid | Every 30 minutes on the local clock |
| Turnaround after estimated arrival | At least 30 minutes |
| Planning speed for capacity estimation | 40 km/h, an initial scheduling assumption |
| Earliest driver departure for pickup | 60 minutes before scheduled start |

Store actual instants as UTC. Expand recurring local windows, splitting overnight hours at midnight and merging touching availability. Subtract exceptions, active schedule blocks and known delays. Compute duration as distance in metres divided by configured metres per minute, rounded up to a full grid interval with at least one interval. This planning estimate is not a promised arrival time.

Offer only future starts where the full half-open interval from pickup through duration plus turnaround fits. Example at 150 km, the default duration rounds 225 minutes to 240. An 08:00 pickup blocks until 12:30. An adjacent 12:30 start is allowed. Drivers must block extra repositioning time when needed.

## Concurrency and changes

Use the same calculation for broadcast, acceptance, availability display and confirmation. A displayed slot is advisory. Recheck on commit with driver and ambulance locked. Enforce separate database overlap constraints for both resources. Reject schedule edits that remove committed time. Rescheduling keeps the original block until an atomic replacement succeeds.

Turning off requests removes outstanding interest and prevents new invitations. Confirmed trips survive this toggle or a new dues block. A subsequent delay prevents another simultaneous live ride. Flag affected future bookings for admin contact and agreement on a new time. Record actual completion separately from reserved end and retain the turnaround buffer. See [database design](database-design.md).
