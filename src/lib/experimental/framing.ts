// Fit the station into the part of the viewport left by the actual text, header and trail.
// Card heights vary with the language, the live titles and the visitor's text size.
export interface Frame {
	width: number;
	height: number;
	top: number;
	bottom: number;
	cardTop: number;
	cardRight: number;
	beside: boolean;
}

export function frameStation(frame: Frame, station: { width: number; height: number }, fov: number) {
	const { width, height, beside } = frame;
	const left = beside ? frame.cardRight + 12 : 0;
	const top = frame.top + 10;
	const bottom = (beside ? frame.bottom : frame.cardTop) - 10;
	const room = Math.max(height * .2, bottom - top);
	const space = Math.max(width * .3, width - left);
	const scale = Math.min(space * .88 / station.width, room * .94 / station.height);
	const distance = height / (2 * Math.tan(fov * Math.PI / 360) * scale);
	return { distance, shiftX: -left / (2 * width), shiftY: .5 - (top + room / 2) / height };
}
