import { useEffect, useState } from "react";
import { ChevronLeft, ChevronRight, Clock3, Eye, MoveRight, ShieldCheck, Sparkles, Swords, Trophy, X } from "lucide-react";

const STEPS = [
	{
		kicker: "01 · BUT DU MATCH",
		title: "Gagnez plus de zones que votre adversaire",
		copy: "Un match dure exactement 5 tours. À la fin de chaque tour, les 3 zones sont comparées. Chaque zone que vous contrôlez rapporte 1 point. Après le tour 5, le plus gros score gagne.",
		bullets: ["3 zones : Gauche, Centre, Droite", "0 à 3 points peuvent être gagnés à chaque tour", "Le score cumule les points des 5 tours"],
		visual: "objective",
	},
	{
		kicker: "02 · CE QUE VOUS FAITES",
		title: "À chaque tour : 1 carte + 1 zone",
		copy: "Choisissez une carte de votre main que vous n’avez jamais jouée, puis choisissez Gauche, Centre ou Droite. Votre choix est secret jusqu’à ce que les deux joueurs aient validé.",
		bullets: ["Une carte ne peut être jouée qu’une fois depuis la main", "La carte reste ensuite sur le plateau", "Vous pouvez ajouter au maximum une action Focus"],
		visual: "turn",
	},
	{
		kicker: "03 · POURQUOI LES CARTES RESTENT",
		title: "Les cartes déjà posées continuent de compter",
		copy: "À chaque nouveau tour, on ne regarde pas seulement la nouvelle carte. Toutes les cartes déjà présentes dans une zone participent au total de cette zone.",
		bullets: ["Tour 1 : vous posez une première carte", "Tour 2 : une deuxième carte peut rejoindre la même zone", "Leurs statistiques s’additionnent pour contrôler cette zone"],
		visual: "stack",
	},
	{
		kicker: "04 · ATK / DEF / PWR",
		title: "Chaque zone demande une statistique précise",
		copy: "Une zone peut utiliser ATK, DEF ou PWR. Cette statistique change au fil des tours. L’interface affiche toujours la statistique du tour actuel et celle du prochain tour.",
		bullets: ["Zone ATK → additionnez uniquement les ATK", "Zone DEF → additionnez uniquement les DEF", "Zone PWR → additionnez uniquement les PWR"],
		visual: "stats",
	},
	{
		kicker: "05 · EXEMPLE COMPLET",
		title: "Le plus grand total contrôle la zone",
		copy: "Exemple : le Centre utilise ATK. Vous avez deux cartes à 500 et 880 ATK, soit 1380. L’adversaire totalise 717 + 380 = 1097. Vous gagnez donc le Centre et marquez +1 point.",
		bullets: ["500 + 880 = 1380", "717 + 380 = 1097", "1380 > 1097 → vous gagnez la zone → +1"],
		visual: "example",
	},
	{
		kicker: "06 · FOCUS",
		title: "Vous n’avez que 3 Focus pour tout le match",
		copy: "Les Focus sont des actions tactiques rares. Vous pouvez en dépenser au plus un par tour. Utilisez-les seulement quand ils peuvent réellement changer le contrôle d’une zone.",
		bullets: ["Boost : +20 % sur la carte jouée pour la résolution de ce tour", "Déplacer : déplace une ancienne carte vers une zone voisine", "Scout : révèle la zone choisie par l’adversaire, jamais sa carte ni son Focus"],
		visual: "focus",
	},
	{
		kicker: "07 · TIMER & STRATÉGIE",
		title: "Vous avez 60 secondes quand le match commence",
		copy: "Le chrono de 60 secondes démarre seulement quand les deux joueurs ont fini ce briefing. Si vous ne jouez pas à temps, le serveur choisit automatiquement une carte et une zone légales, sans dépenser de Focus.",
		bullets: ["Regardez la statistique active avant de choisir votre carte", "Regardez aussi « prochain tour » pour préparer votre plateau", "Essayez de renforcer une zone sans abandonner complètement les deux autres"],
		visual: "timer",
	},
] as const;

function RulesVisual({ type }: { type: (typeof STEPS)[number]["visual"] }) {
	if (type === "objective") return <div className="arena-rules-board">
		{["GAUCHE", "CENTRE", "DROITE"].map((label, index) => <div className="arena-rules-zone" key={label}>
			<span>{label}</span><strong>{["ATK", "DEF", "PWR"][index]}</strong><i>{index === 1 ? "+1" : "0"}</i>
		</div>)}
		<footer>Exemple du tour : vous contrôlez le Centre → vous marquez 1 point</footer>
	</div>;

	if (type === "turn") return <div className="arena-rules-turn-flow">
		<div className="arena-rules-mini-card"><span>VOTRE MAIN</span><b>Carte A</b><small>ATK 820 · DEF 500 · PWR 610</small></div>
		<MoveRight />
		<div className="arena-rules-choice"><b>CENTRE</b><span>Choisir une zone</span></div>
		<MoveRight />
		<div className="arena-rules-lock"><ShieldCheck /><b>VALIDER</b><span>Choix secret</span></div>
	</div>;

	if (type === "stack") return <div className="arena-rules-stack-example">
		<div><small>TOUR 1</small><b>Carte A</b><span>ATK 500</span></div>
		<span>+</span>
		<div><small>TOUR 2</small><b>Carte B</b><span>ATK 880</span></div>
		<strong>= 1380 ATK dans la zone</strong>
	</div>;

	if (type === "stats") return <div className="arena-rules-stat-grid">
		<div><b>GAUCHE</b><strong>ATK</strong><span>Prochain : DEF</span></div>
		<div><b>CENTRE</b><strong>DEF</strong><span>Prochain : PWR</span></div>
		<div><b>DROITE</b><strong>PWR</strong><span>Prochain : ATK</span></div>
	</div>;

	if (type === "example") return <div className="arena-rules-score-example">
		<div><span>VOUS</span><b>500 + 880</b><strong>1380</strong></div>
		<i>VS</i>
		<div><span>ADVERSAIRE</span><b>717 + 380</b><strong>1097</strong></div>
		<footer><Trophy size={16} /> 1380 &gt; 1097 → Centre gagné → +1 point</footer>
	</div>;

	if (type === "focus") return <div className="arena-rules-focus-grid">
		<div><Sparkles /><b>BOOST</b><span>+20 % ce tour</span></div>
		<div><MoveRight /><b>DÉPLACER</b><span>ancienne carte · zone voisine</span></div>
		<div><Eye /><b>SCOUT</b><span>révèle seulement la zone</span></div>
		<footer><span className="arena-rules-chips">● ● ●</span> seulement 3 Focus pour les 5 tours</footer>
	</div>;

	return <div className="arena-rules-timer">
		<Clock3 /><strong>60</strong><span>secondes par tour</span>
		<small><ShieldCheck size={15} /> Le serveur joue automatiquement si le temps expire</small>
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
	useEffect(() => { if (open) setStep(0); }, [open]);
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
				<div><span className="arena-rules-kicker">{item.kicker}</span><h2 id="arena-rules-title">{item.title}</h2></div>
				{ready && <button type="button" className="arena-rules-close" onClick={onClose} aria-label="Fermer les règles"><X /></button>}
			</header>

			<div className="arena-rules-content">
				<RulesVisual type={item.visual} />
				<p>{item.copy}</p>
				<ul className="arena-rules-bullets">
					{item.bullets.map((bullet) => <li key={bullet}>{bullet}</li>)}
				</ul>
			</div>

			<footer className="arena-rules-footer">
				<div>
					<div className="arena-rules-progress" aria-label={`Étape ${step + 1} sur ${STEPS.length}`}>
						{STEPS.map((_, index) => <span key={index} data-active={index === step} />)}
					</div>
					<small className="arena-rules-step-count">{step + 1} / {STEPS.length}</small>
				</div>
				<div className="arena-rules-nav">
					<button type="button" disabled={step === 0} onClick={() => setStep((value) => Math.max(0, value - 1))}><ChevronLeft /> Précédent</button>
					{last
						? <button type="button" className="primary" onClick={onFinish} disabled={waitingForOpponent && ready}>{ready ? waitingForOpponent ? `En attente de @${opponentName}…` : "Retour au plateau" : <><Swords /> J’ai compris, jouer</>}</button>
						: <button type="button" className="primary" onClick={() => setStep((value) => Math.min(STEPS.length - 1, value + 1))}>Suivant <ChevronRight /></button>}
				</div>
			</footer>
		</section>
	</div>;
}
