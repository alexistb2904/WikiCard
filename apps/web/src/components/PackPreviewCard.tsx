type PackPreviewCardProps = {
	packKey: string;
	cards: number;
};

export function PackPreviewCard({ packKey, cards }: PackPreviewCardProps) {
	const kind = packKey.toUpperCase();
	const elite = kind === "ELITE";
	const lucky = kind === "LUCKY";
	const accent = elite ? "#C9B6EE" : lucky ? "#9BDCC4" : "#EFC374";
	const ink = elite ? "#171924" : lucky ? "#10231F" : "#1C211D";
	const edition = elite ? "03" : lucky ? "02" : "01";
	const title = elite ? "PRESTIGE" : lucky ? "FORTUNE" : "ARCHIVES";
	const subtitle = elite ? "LA COLLECTION RARE" : lucky ? "LA BELLE SURPRISE" : "LE PREMIER TIRAGE";

	return (
		<svg className="pack-preview-card" viewBox="0 0 240 320" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true" focusable="false">
			<rect x="5" y="5" width="230" height="310" rx="18" fill={ink} stroke={accent} strokeWidth="3" />
			<rect x="12" y="12" width="216" height="296" rx="13" stroke={accent} strokeOpacity=".52" />
			<rect x="19" y="19" width="202" height="282" rx="9" stroke="#F3EBD6" strokeOpacity=".15" />
			<path d="M29 57H211M29 263H211" stroke={accent} strokeOpacity=".58" />
			<path d="M29 61H211M29 267H211" stroke={accent} strokeOpacity=".15" />
			<path d="M30 75V91M30 75H46M210 75V91M210 75H194M30 248V232M30 248H46M210 248V232M210 248H194" stroke={accent} strokeOpacity=".48" strokeWidth="1.4" />
			<text x="30" y="43" fill="#F7EFDB" fontSize="12" fontWeight="800" letterSpacing="2.1" fontFamily="Georgia, serif">
				WIKICARD
			</text>
			<text x="209" y="42" textAnchor="end" fill={accent} fontSize="12" fontWeight="700" letterSpacing="1" fontFamily="Georgia, serif">
				{edition}
			</text>
			<circle cx="120" cy="157" r="76" stroke={accent} strokeOpacity=".16" />
			<circle cx="120" cy="157" r="66" stroke={accent} strokeOpacity=".37" />
			<circle cx="120" cy="157" r="60" fill={accent} fillOpacity=".045" />
			<path d="M120 75V84M120 230V239M38 157H47M193 157H202" stroke={accent} strokeWidth="1.7" strokeLinecap="round" />
			<circle cx="120" cy="86" r="2" fill={accent} />
			<circle cx="120" cy="228" r="2" fill={accent} />
			{elite ? (
				<g stroke={accent} strokeLinejoin="round" strokeLinecap="round">
					<path d="M120 102 156 137 143 188 120 203 97 188 84 137 120 102Z" fill={accent} fillOpacity=".13" strokeWidth="2.3" />
					<path d="M84 137H156M97 188 120 137 143 188M120 102V137M120 137V203" strokeWidth="1.5" strokeOpacity=".8" />
					<path d="M71 185C62 169 62 144 72 124M169 185C178 169 178 144 168 124" strokeWidth="1.7" strokeOpacity=".75" />
					<path d="m70 174-9-5m10-9-10-7m10-9-8-8m107 38 9-5m-10-9 10-7m-10-9 8-8" strokeWidth="1.4" strokeOpacity=".7" />
					<path d="m120 89 3 7 7 3-7 3-3 7-3-7-7-3 7-3 3-7Z" fill={accent} stroke="none" />
				</g>
			) : lucky ? (
				<g stroke={accent} strokeLinecap="round" strokeLinejoin="round">
					<path
						d="M120 161c-30-31-22-55-4-55 14 0 20 12 19 22 11-11 29-6 29 9 0 17-24 26-44 24Zm0 0c30 31 22 55 4 55-14 0-20-12-19-22-11 11-29 6-29-9 0-17 24-26 44-24Z"
						fill={accent}
						fillOpacity=".13"
						strokeWidth="2.1"
					/>
					<path
						d="M120 161c31-30 55-22 55-4 0 14-12 20-22 19 11 11 6 29-9 29-17 0-26-24-24-44Zm0 0c-31 30-55 22-55 4 0-14 12-20 22-19-11-11-6-29 9-29 17 0 26 24 24 44Z"
						fill={accent}
						fillOpacity=".08"
						strokeWidth="2.1"
					/>
					<path d="m120 145 16 16-16 16-16-16 16-16Z" fill={ink} strokeWidth="2" />
					<circle cx="120" cy="161" r="4" fill={accent} stroke="none" />
				</g>
			) : (
				<g stroke={accent} strokeLinecap="round" strokeLinejoin="round">
					<path d="M120 101v18M111 110h18M94 121l-6-7m58 7 6-7" strokeWidth="1.6" />
					<circle cx="120" cy="103" r="2.6" fill={accent} stroke="none" />
					<path d="M120 141c-12-10-30-12-47-6v48c18-5 36-3 47 7 11-10 29-12 47-7v-48c-17-6-35-4-47 6Z" fill={accent} fillOpacity=".12" strokeWidth="2.4" />
					<path d="M120 141v49M83 147c11-2 22 0 30 5M83 159c11-2 22 0 30 5M157 147c-11-2-22 0-30 5M157 159c-11-2-22 0-30 5" strokeWidth="1.5" strokeOpacity=".78" />
					<path d="M90 196c11-3 22-1 30 5 8-6 19-8 30-5" strokeWidth="1.5" strokeOpacity=".6" />
				</g>
			)}
			<text x="120" y="255" textAnchor="middle" fill={accent} fontSize="12" fontWeight="700" letterSpacing="3" fontFamily="Georgia, serif">
				{title}
			</text>
			<text x="120" y="286" textAnchor="middle" fill="#F7EFDB" fontSize="12" fontWeight="800" letterSpacing="1.8" fontFamily="Georgia, serif">
				{cards} CARTE{cards > 1 ? "S" : ""}
			</text>
			<text x="120" y="300" textAnchor="middle" fill={accent} fillOpacity=".8" fontSize="5.5" fontWeight="700" letterSpacing="1.5" fontFamily="Arial, sans-serif">
				{subtitle}
			</text>
		</svg>
	);
}
