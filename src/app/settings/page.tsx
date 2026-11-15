import { Settings } from "lucide-react";
import { UpdateManager } from "@/components/UpdateManager";

export default function SettingsPage() {
  return (
    <div className="page-shell settings-page">
      <header className="settings-page-header">
        <div className="eyebrow"><span className="eyebrow-line" /> PARAMÈTRES DE L'APPLICATION</div>
        <h1>Paramètres</h1>
        <p>Gère les réglages d'Atelier Roman et les mises à jour de l'application.</p>
      </header>

      <section className="settings-section">
        <div className="settings-section-heading">
          <div className="settings-section-icon"><Settings size={18} /></div>
          <div>
            <h2>Maintenance et mises à jour</h2>
            <p>Configure l'accès sécurisé à GitHub, vérifie les nouvelles versions et installe-les sans remplacer manuellement les fichiers.</p>
          </div>
        </div>
        <UpdateManager />
      </section>
    </div>
  );
}
