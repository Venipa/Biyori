//! macOS trackpad scroll phases. Web pages only see wheel deltas; whether the fingers are still on the pad lives in
//! NSEvent.phase, which Safari's swipe navigation is built on. A local monitor in the app process reads it.

use block2::RcBlock;
use objc2::rc::Retained;
use objc2::runtime::AnyObject;
use objc2_app_kit::{NSEvent, NSEventMask, NSEventPhase};
use std::ptr::NonNull;

/// `began`: fingers start a scroll; `ended`: they lifted; `cancelled`: touched and left without scrolling.
pub struct ScrollPhase {
	pub phase: &'static str,
	/// System Settings > Trackpad natural scrolling
	pub natural: bool,
	/// System Settings > Trackpad > Swipe between pages (two fingers)
	pub swipe_enabled: bool,
}

pub fn phase_name(phase: NSEventPhase) -> Option<&'static str> {
	if phase == NSEventPhase::Began {
		Some("began")
	} else if phase == NSEventPhase::Ended {
		Some("ended")
	} else if phase == NSEventPhase::Cancelled {
		Some("cancelled")
	} else {
		None
	}
}

/// Watches scroll events of this app (they pass through unchanged). Must be created on the main thread, which is
/// Electron's main process JS thread. Mouse wheels have no phase and momentum events have only a momentum phase, so
/// neither reaches `on_phase`.
pub struct Monitor {
	token: Option<Retained<AnyObject>>,
}

impl Monitor {
	pub fn start(on_phase: impl Fn(ScrollPhase) + 'static) -> Self {
		let block = RcBlock::new(move |event: NonNull<NSEvent>| -> *mut NSEvent {
			let ns = unsafe { event.as_ref() };
			if let Some(phase) = phase_name(ns.phase()) {
				on_phase(ScrollPhase {
					phase,
					natural: ns.isDirectionInvertedFromDevice(),
					swipe_enabled: NSEvent::isSwipeTrackingFromScrollEventsEnabled(),
				});
			}
			event.as_ptr()
		});
		let token = unsafe { NSEvent::addLocalMonitorForEventsMatchingMask_handler(NSEventMask::ScrollWheel, &block) };
		Self { token }
	}
}

impl Drop for Monitor {
	fn drop(&mut self) {
		if let Some(token) = self.token.take() {
			unsafe { NSEvent::removeMonitor(&token) };
		}
	}
}

#[cfg(test)]
mod tests {
	use super::phase_name;
	use objc2_app_kit::NSEventPhase;

	#[test]
	fn only_gesture_edges_are_reported() {
		assert_eq!(phase_name(NSEventPhase::Began), Some("began"));
		assert_eq!(phase_name(NSEventPhase::Ended), Some("ended"));
		assert_eq!(phase_name(NSEventPhase::Cancelled), Some("cancelled"));
		assert_eq!(phase_name(NSEventPhase::Changed), None);
		assert_eq!(phase_name(NSEventPhase::None), None);
		assert_eq!(phase_name(NSEventPhase::MayBegin), None);
	}
}
