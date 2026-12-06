"""Render a printable HTML attachment from an authorized veterinary summary."""

from datetime import datetime
from html import escape
from zoneinfo import ZoneInfo


def report_html(summary, timezone):
    def text(value):
        return escape(str(value))

    def local_time(value):
        return datetime.fromisoformat(value).astimezone(ZoneInfo(timezone)).strftime("%Y-%m-%d %H:%M %Z")

    pet = summary["cat"]
    window = summary["window"]
    details = [f"<p><strong>Species</strong> {text(pet['species'].title())}</p>"]
    if pet.get("age") is not None:
        details.append(f"<p><strong>Age on profile</strong> {text(pet['age'])} years</p>")
    if pet.get("special_care"):
        details.append(f"<p><strong>Special care</strong> {text(pet['special_care'])}</p>")

    timeline = []
    for event in summary.get("timeline", []):
        kind = event["event_type"]
        label = text({"litter": "Urination", "stool": "Bowel movement"}.get(kind, kind.replace("_", " ").capitalize()))
        fields = ", ".join(
            f"{text(key.replace('_', ' '))}: {text(value)}"
            for key, value in event.get("details", {}).items() if value is not None
        )
        attribution = " · ".join(
            f"{label} {text(event[key])}"
            for key, label in (("recorded_by", "Recorded by"), ("performed_by", "Care by"))
            if event.get(key)
        )
        timeline.append(
            f"<tr><td>{text(local_time(event['occurred_at']))}</td><td>{label}</td>"
            f"<td>{fields}</td><td>{attribution}</td></tr>"
        )
    if not timeline:
        timeline.append('<tr><td colspan="4">No observations were recorded in this period.</td></tr>')

    stats = []
    for pattern in summary.get("patterns", []):
        pattern_id = pattern.get("pattern_id")
        if pattern_id == "frequency":
            counts = ", ".join(
                f"{text(name.replace('_', ' '))}: {text(count)}"
                for name, count in pattern.get("counts", {}).items()
            )
            if counts:
                stats.append(f"<li>Recorded observations: {counts}</li>")
        elif pattern_id == "weight_trend" and pattern.get("change_kg") is not None:
            stats.append(f"<li>Recorded weight change: {text(pattern['change_kg'])} kg</li>")
        elif pattern_id == "vomiting_after_meal" and pattern.get("status") == "observed":
            stats.append(f"<li>Vomiting after a meal: {text(pattern['numerator'])} of {text(pattern['denominator'])} observations with meal timing</li>")
        elif pattern_id == "food_change_comparison" and pattern.get("status") == "observed":
            stats.append(f"<li>Vomiting around food change: {text(pattern['before_count'])} before, {text(pattern['after_count'])} after</li>")

    alerts = [f"<p>{text(flag['recommended_wording'])}</p>" for flag in summary.get("red_flags", [])]
    alerts.extend(f"<p>{text(note)}</p>" for note in summary.get("limitations", []))
    sample_note = "<p><strong>Includes sample data for demo</strong></p>" if summary.get("includes_sample_data") else ""
    return f"""<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Veterinary report — {text(pet['name'])}</title>
<style>
body {{ font: 16px/1.6 system-ui, sans-serif; max-width: 56rem; margin: 2rem auto; padding: 0 1rem; color: #23352b; }}
h1, h2 {{ line-height: 1.2; }}
table {{ width: 100%; border-collapse: collapse; }}
td, th {{ text-align: left; padding: .5rem; border-bottom: 1px solid #aaa; vertical-align: top; }}
</style>
</head>
<body>
<h1>Veterinary report for {text(pet['name'])}</h1>
<p>{text(local_time(window['start']))} to {text(local_time(window['end']))}</p>
{sample_note}
{''.join(details)}
{('<h2>Health notes</h2>' + ''.join(alerts)) if alerts else ''}
{('<h2>Recorded patterns</h2><ul>' + ''.join(stats) + '</ul>') if stats else ''}
<h2>Care and observation timeline</h2>
<table>
<thead><tr><th>Time</th><th>Observation</th><th>Details</th><th>Attribution</th></tr></thead>
<tbody>{''.join(timeline)}</tbody>
</table>
<p>These observations are provided for veterinary review.</p>
</body>
</html>
""".encode("utf-8")
