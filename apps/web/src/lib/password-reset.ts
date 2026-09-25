export function validateNewPassword(password: string, confirmation: string): string | null {
	if (password.length < 10) return "Le mot de passe doit contenir au moins 10 caractères.";
	if (password.length > 128) return "Le mot de passe est trop long.";
	if (password !== confirmation) return "Les mots de passe ne correspondent pas.";
	return null;
}
