import { Link } from "@tanstack/react-router";
import { BrandMark } from "./BrandMark";

export function SiteFooter() {
	return (
		<footer className="site-footer">
			<div className="site-footer-brand">
				<BrandMark compact />
				<div>
					<b>WikiCard</b>
					<small>JEU TCG</small>
				</div>
			</div>
			<nav aria-label="Navigation secondaire">
				<Link to="/privacy">Confidentialité</Link>
				<Link to="/data-rights">Vos droits & données</Link>
				<Link to="/cookies">Cookies & stockage</Link>
				<Link to="/terms">CGU</Link>
				<Link to="/community-rules">Règles de la communauté</Link>
				<Link to="/legal">Mentions légales</Link>
				<Link to="/alternative-wikimaster">Alternative à WikiMaster</Link>
			</nav>
			<small>© {new Date().getFullYear()} WikiCard · Projet indépendant, non affilié à Wikimedia Foundation.</small>
		</footer>
	);
}
