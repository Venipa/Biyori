mod anitomy;
pub mod detect;
pub mod identify;
#[cfg(not(test))]
pub mod native;
pub mod parse;
pub mod scan;
#[cfg(target_os = "macos")]
pub mod scroll_gesture;
pub mod search;
pub mod store;
pub mod types;
pub mod watch;

pub const VERSION: &str = env!("CARGO_PKG_VERSION");

#[cfg(test)]
mod tests {
	#[test]
	fn version_is_set() {
		assert!(!crate::VERSION.is_empty());
	}
}
