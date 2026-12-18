# One server process, no Redis or horizontal scaling

Sketchly is a hobby project that will never have more than 4–5 Participants online at once, so a single backend process holds every open Board and broadcasts updates in memory. We don't use Redis pub/sub or run several instances, not even as a local Docker Compose demo. The added moving parts would buy nothing at this scale. If that assumption ever changes, live fan-out is the piece to revisit.
