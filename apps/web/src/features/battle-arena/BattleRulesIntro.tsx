import { useEffect, useState } from "react";
import { ChevronLeft, ChevronRight, Clock3, Crosshair, Eye, MoveRight, ShieldCheck, Sparkles, Swords, Trophy, X } from "lucide-react";

const STEPS = [
	{
		kicker: "01 · OBJECTIF",
		title: "Contrôlez le plateau, pas une seule carte",
		copy: "La partie dure 5 tours. À chaque fin de tour, chacune des 3 zones contrôlées rapporte 1 point d’influence. Après le tour 5, le plus d’influence gagne. En cas d’égalité, le serveur compare le total de zones gagnées puis les valeurs de contrôle gagnantes ; si tout est encore égal, le match est nul.",
		visual: "objective",
	},
	{
		kicker: "02 · VOTRE TOUR",
		title: "Une carte, une zone, puis verrouillez",
		copy: "Choisissez une carte encore en main et Gauche, Centre ou Droite. Votre choix reste secret. Les deux cartes ne sont révélées qu’une fois les deux joueurs prêts.",
		visual: "play",
	},
	{
		kicker: "03 · CONTRÔLE",
		title: "Additionnez la statistique de la zone",
		copy: "Chaque zone utilise ATK, DEF ou PWR et annonce déjà la statistique du prochain tour. Toutes vos cartes présentes dans la zone s’additionnent.",
		visual: "stats",
	},
	{
		kicker: "04 · FOCUS",
		title: "3 jetons pour créer un vrai choix tactique",
		copy: "Boost augmente de 20 % la carte jouée pour ce tour. Déplacer envoie une carte posée lors d’un tour précédent vers une zone voisine. Scout révèle seulement la zone choisie par l’adversaire, jamais sa carte ni son Focus.",
		visual: "focus",
	},
	{
		kicker: "05 · TIMER",
		title: "20 secondes, mais seulement après le briefing",
		copy: "Le chrono serveur démarre quand les deux joueurs ont terminé ces règles. En cas d’AFK, le serveur joue une carte et une zone légales sans dépenser de Focus.",
		visual: "timer",
	},
] as const;

function RulesVisual({ type }: { type: (typeof STEPS)[number]["visual"] }) {
	if (type === "objective") {
		return <div className="arena-rules-board" aria-label="Exemple d’un plateau à trois zones">
			{["GAUCHE", "CENTRE", "DROITE"].map((label, index) => <div className="arena-rules-zone" key={label}>
				<span>{label}</span>
				<strong>{["ATK", "DEF", "PWR"][index]}</strong>
				<i>{index === 1 ? "●" : "○"}</i>
			</div>)}
		</div>;
	}
	if (type === "play") {
		return <div className="arena-rules-playflow" aria-label="Exemple de pose secrète">
			<div className="arena-rules-mini-card"><span>ULTRA RARE</span><b>WikiCard</b><small>ATK 82 · DEF 64</small></div>
			<MoveRight />
			<div className="arena-rules-facedown"><b>W</b><span>choix secret</span></div>
			<MoveRight />
			<div className="arena-rules-target"><Crosshair /><b>CENTRE</b></div>
		</div>;
	}
	if (type === "stats") {
		return <div className="arena-rules-score-example">
			<div><span>VOS CARTES</span><b>82 + 43</b><strong>125</strong></div>
			<i>VS</i>
			<div><span>ADVERSAIRE</span><b>108</b><strong>108</strong></div>
			<footer><Swords size={16} /> Zone ATK contrôlée → +1 influence</footer>
		</div>;
	}
	if (type === "focus") {
		return <div className="arena-rules-focus-grid">
			<div><Sparkles /><b>BOOST</b><span>+20 % ce tour</span></div>
			<div><MoveRight /><b>DÉPLACER</b><span>zone voisine</span></div>
			<div><Eye /><b>SCOUT</b><span>révèle la zone</span></div>
			<footer><span className="arena-rules-chips">● ● ●</span> 3 Focus pour tout le match</footer>
		</div>;
	}
	return <div className="arena-rules-timer">
		<Clock3 />
		<strong>20</strong>
		<span>secondes par tour</span>
		<small><ShieldCheck size={15} /> Le serveur reste autoritaire</small>
	</div>;
}

export function BattleRulesIntro({
	open,
	opponentName,
	ready,
	waitingForOpponent,
	onFinish,
	onClose,
}: {
	open: boolean;
	opponentName: string;
	ready: boolean;
	waitingForOpponent: boolean;
	onFinish(): void;
	onClose(): void;
}) {
	const [step, setStep] = useState(0);
	useEffect(() => {
		if (open) setStep(0);
	}, [open]);
	useEffect(() => {
		if (!open) return;
		const onKey = (event: KeyboardEvent) => {
			if (event.key === "Escape" && ready) onClose();
			if (event.key === "ArrowLeft") setStep((value) => Math.max(0, value - 1));
			if (event.key === "ArrowRight") setStep((value) => Math.min(STEPS.length - 1, value + 1));
		};
		window.addEventListener("keydown", onKey);
		return () => window.removeEventListener("keydown", onKey);
	}, [open, ready, onClose]);
	if (!open) return null;
	const item = STEPS[step]!;
	const last = step === STEPS.length - 1;
	return <div className="arena-rules-backdrop">
		<section className="arena-rules-dialog" role="dialog" aria-modal="true" aria-labelledby="arena-rules-title">
			<header>
				<div>
					<span className="arena-rules-kicker">{item.kicker}</span>
					<h2 id="arena-rules-title">{item.title}</h2>
				</div>
				{ready && <button type="button" className="arena-rules-close" onClick={onClose} aria-label="Fermer les règles"><X /></button>}
			</header>
			<div className="arena-rules-content">
				<RulesVisual type={item.visual} />
				<p>{item.copy}</p>
			</div>
			<footer className="arena-rules-footer">
				<div className="arena-rules-progress" aria-label={`Étape ${step + 1} sur ${STEPS.length}`}>
					{STEPS.map((_, index) => <span key={index} data-active={index === step} />)}
				</div>
				<div className="arena-rules-nav">
					<button type="button" disabled={step === 0} onClick={() => setStep((value) => Math.max(0, value - 1))}><ChevronLeft /> Précédent</button>
					{last ? <button type="button" className="primary" onClick={onFinish} disabled={waitingForOpponent && ready}>
						{ready ? waitingForOpponent ? `En attente de @${opponentName}…` : "Retour au plateau" : <><Trophy /> Je suis prêt</>}
					</button> : <button type="button" className="primary" onClick={() => setStep((value) => Math.min(STEPS.length - 1, value + 1))}>Suivant <ChevronRight /></button>}
				</div>
			</footer>
		</section>
	</div>;
}
