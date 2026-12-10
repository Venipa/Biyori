use std::collections::HashMap;
use zvariant::{OwnedValue, Value};

/** What one MPRIS player reports through `Properties.GetAll("org.mpris.MediaPlayer2.Player")`. */
#[derive(Debug, Default, PartialEq)]
pub struct PlayerState {
	pub status: String,
	pub url: Option<String>,
	pub title: Option<String>,
}

/** Text of a value, unwrapping one variant level: Metadata is a{sv}, so its values arrive boxed. */
fn text(value: &Value) -> Option<String> {
	let value = match value {
		Value::Value(inner) => inner.as_ref(),
		other => other,
	};
	<&str>::try_from(value).ok().map(str::trim).filter(|text| !text.is_empty()).map(str::to_owned)
}

pub fn player_state(props: &HashMap<String, OwnedValue>) -> PlayerState {
	let mut state = PlayerState { status: props.get("PlaybackStatus").and_then(|value| text(value)).unwrap_or_default(), ..Default::default() };
	let meta = props.get("Metadata").map(|value| -> &Value { value });
	let meta = match meta {
		Some(Value::Value(inner)) => Some(inner.as_ref()),
		other => other,
	};
	if let Some(Value::Dict(dict)) = meta {
		for (key, value) in dict.iter() {
			match text(key).as_deref() {
				Some("xesam:url") => state.url = text(value),
				Some("xesam:title") => state.title = text(value),
				_ => {}
			}
		}
	}
	state
}

#[cfg(test)]
mod tests {
	use super::*;
	use zvariant::serialized::Context;
	use zvariant::{to_bytes, LE};

	/** Round-trips through the D-Bus wire format, the same shape GetAll returns. */
	fn wire(props: HashMap<&str, Value>) -> HashMap<String, OwnedValue> {
		let encoded = to_bytes(Context::new_dbus(LE, 0), &props).unwrap();
		encoded.deserialize().unwrap().0
	}

	#[test]
	fn reads_status_url_and_title_from_getall() {
		let meta: HashMap<&str, Value> = HashMap::from([
			("xesam:url", Value::from("file:///home/a/%5BKuramanime%5D%20Mushoku%20-%2001.mkv")),
			("xesam:title", Value::from("[Kuramanime] Mushoku no Eiyuu - 01")),
			("mpris:length", Value::from(1_420_051_968_i64)),
		]);
		let props = wire(HashMap::from([("PlaybackStatus", Value::from("Playing")), ("Metadata", Value::from(meta))]));
		assert_eq!(
			player_state(&props),
			PlayerState {
				status: "Playing".into(),
				url: Some("file:///home/a/%5BKuramanime%5D%20Mushoku%20-%2001.mkv".into()),
				title: Some("[Kuramanime] Mushoku no Eiyuu - 01".into()),
			}
		);
	}

	#[test]
	fn missing_metadata_is_empty() {
		let props = wire(HashMap::from([("PlaybackStatus", Value::from("Paused"))]));
		assert_eq!(player_state(&props), PlayerState { status: "Paused".into(), ..Default::default() });
	}
}
