import { Link } from "@tanstack/react-router";
import { BrandMark } from "./BrandMark";

const LEGAL_LINKS = [
	{ to: "/privacy", label: "Confidentialité" },
	{ to: "/data-rights", label: "Vos droits & données" },
	{ to: "/cookies", label: "Cookies & stockage" },
	{ to: "/terms", label: "Conditions d’utilisation" },
	{ to: "/community-rules", label: "Règles de la communauté" },
	{ to: "/legal", label: "Mentions légales" },
] as const;

export function SiteFooter() {
	return (
		<footer className="site-footer">
			<div className="site-footer-main">
				<div className="site-footer-brand">
					<BrandMark compact />
					<div>
						<b>WikiCard</b>
						<small>JEU TCG</small>
					</div>
				</div>

				<nav aria-label="Navigation secondaire">
					<a href="https://www.reddit.com/r/WikiCard/" target="_blank" rel="noreferrer">
						Reddit de la communauté
					</a>
					<details className="site-footer-legal">
						<summary>Informations légales</summary>
						<div className="site-footer-legal-menu">
							{LEGAL_LINKS.map((item) => (
								<Link key={item.to} to={item.to}>
									{item.label}
								</Link>
							))}
						</div>
					</details>
				</nav>

				<a className="site-footer-contact" href="mailto:wikicard@alexistb.com">
					<span>Contact</span>
					<strong>wikicard@alexistb.com</strong>
				</a>
			</div>

			<div className="site-footer-bottom">
				<small>© {new Date().getFullYear()} WikiCard</small>
				<Link className="site-footer-discreet-link" to="/alternative-wikimaster" aria-label="WikiCard, alternative à WikiMaster">
					Alternative à WikiMaster
				</Link>
				<small>Projet indépendant, non affilié à Wikimedia Foundation.</small>
			</div>
		</footer>
	);
}
