# The live text as the snow hill

The design to build: `look.png`, the live card in a chat, three times: sent once, later that night, in the morning. It is the small snow
hill widget itself (side/shots-widget, Shared/SnowHill.swift), a little higher, with the school's name on top beside the round icon
that Messages itself puts there. The school is made up. Row by row the picture is a mock-up, put together from pictures of the
widget on a simulator, so tiny steps at its edges are the mock-up's, not the design's.

Points of a card 240 wide and 262 high (three pixels of look.png's card to a point). One point of the widget's plan (164.33 square,
HillScene and HillPlan in SnowHill.swift) is 1.4605 points here, and everything of it stands 22 points lower.

| What | Where | Size, color |
| --- | --- | --- |
| Messages' own icon | x 6, y 6 | about 31 x 24, drawn by Messages, never by the card |
| School's name | from x 42.7, middle at y 18 | 12.3, medium; BED6D0 on green, EBF6FF on blue |
| Sky | from the top to behind the hill | 0E2E2C to 143F3C; closed 1184CE to 1791DC |
| Snowflake (icon.svg's crystal) | middle x 120, foot y 137.4 | 0.1847 points to one of the icon's; unlit 245F59; lit 5FE3CC to 45D4BD; closed FFFFFF |
| Light in it | from the foot up, height x the chance | soft glow as in HillFull |
| Hill | crest at x 120, y 145.4 | FFFFFF, F3F9FD, BDD9EE |
| Number | from x 23.4, baseline y 214 | 73, bold, 143F3C; the percent sign 0.46 of it, raised |
| Day | ends at x 216.6, same baseline | 18.3, semibold |
| "Chance of no school" | from x 23.4, baseline y 239.6 | 17.5, semibold |
| "Closed" | from x 23.4, baseline y 214 | 59.9, bold, 0B84CC |
| "Today · Posted 5:42 AM" | from x 23.4, baseline y 239.6 | 17.5, semibold, 0A65A3; smaller if it does not fit |

The other states (delayed, no school, not posted, no update) are in SnowHill.swift: HillWords and HillColors.
