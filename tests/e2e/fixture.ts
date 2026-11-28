import type { BookProject } from "../../src/lib/types";

export const SAMPLE_ID = "sample-novel";

const SCENE_1 = `Camille poussa la porte du phare un peu après minuit. Le couloir était vide. Elle retint son souffle, la main encore posée sur le bois humide, et écouta le vent chercher une entrée entre les pierres.

— Il y a quelqu'un ? demanda-t-elle.

Personne ne répondit. Sur la table de la salle des cartes, la radio grésillait pourtant, et une voix qu'elle n'avait pas entendue depuis dix ans répétait une suite de chiffres, lentement, comme on récite une prière.

Elle reconnut la voix de son père avant de comprendre les chiffres. Quatre, sept, sept, un. Puis le silence, et de nouveau quatre, sept, sept, un. Camille s'approcha, effleura le cadran sans oser le tourner. Le signal venait du large, là où aucune balise n'émettait plus depuis la fermeture de la station.`;

const SCENE_2 = `Au matin, Jonas Keller l'attendait sur le quai, les mains enfoncées dans les poches de son ciré jaune.

— Tu n'aurais pas dû monter là-haut toute seule, dit-il.

— Tu savais que la radio fonctionnait encore ?

Il haussa les épaules, regarda la mer plutôt que de la regarder, elle. Camille connaissait ce geste. Jonas faisait le même à quinze ans, quand il mentait à leur professeur de mathématiques.

— Tout le monde sait que ce phare ne sert plus à rien, répondit-il enfin. Laisse tomber, Camille. Ton père est mort en mer. Ça ne changera pas.

Elle sortit de sa poche le carnet où elle avait noté les chiffres, et le lui tendit sans un mot.`;

const SCENE_3 = `Les archives de la capitainerie sentaient le sel et le carton mouillé. Camille y passa l'après-midi, à remonter les registres de l'année 2014, jusqu'à trouver la page qu'on avait arrachée.

Il restait la marge, et dans la marge, une initiale : K.`;

/** A small but complete novel in progress, used by tests and screenshots. Returns a fresh copy each time. */
export function sampleProject(overrides: Partial<BookProject> = {}): BookProject {
  const words = (text: string) => text.trim().split(/\s+/).filter(Boolean).length;
  const project: BookProject = {
    id: SAMPLE_ID,
    title: "Le dernier signal",
    subtitle: "Roman",
    pitch: "Dix ans après la disparition de son père en mer, une journaliste capte sa voix sur la radio d'un phare désaffecté.",
    synopsis: "Camille Dumas, journaliste, revient à Port-Brume pour vendre la maison familiale. Une nuit, la radio du phare désaffecté diffuse la voix de son père, disparu en mer dix ans plus tôt, récitant une suite de chiffres. Avec l'aide réticente de Jonas Keller, ami d'enfance devenu pilote du port, elle découvre que la station d'écoute n'a jamais vraiment fermé et que la disparition de son père couvrait un trafic organisé par la capitainerie. Elle devra choisir entre publier la vérité et protéger ceux qu'elle aime.",
    genre: "Thriller",
    subgenre: "Mystère maritime",
    themes: "Mémoire, vérité, loyauté",
    tone: "Tendu, mélancolique, atmosphérique",
    pointOfView: "Troisième personne, focalisation interne sur Camille",
    tense: "Passé simple et imparfait",
    setting: "Port-Brume, petite ville portuaire de Bretagne",
    era: "Contemporain",
    targetAudience: "Adulte",
    protagonistName: "Camille Dumas",
    protagonistAge: "32",
    protagonistProfession: "Journaliste",
    centralConflict: "Camille doit découvrir qui émet le signal et pourquoi on lui a menti sur la mort de son père.",
    ending: "Camille publie l'enquête, au prix de son amitié avec Jonas.",
    styleNotes: "Phrases précises, sensorielles. Peu d'adverbes. Dialogues brefs.",
    targetWords: "80000",
    targetChapters: "24",
    storyLanguage: "Français",
    originalIdea: "Une femme entend la voix de son père mort sur une vieille radio de phare.",
    createdAt: "2026-09-01T10:00:00.000Z",
    updatedAt: "2026-11-10T18:30:00.000Z",
    mode: "advanced",
    wordCount: 0,
    status: "writing",
    manuscript: "",
    manuscriptAnnotations: [],
    characters: [
      { id: "character-camille", name: "Camille Dumas", firstName: "Camille", lastName: "Dumas", role: "Protagoniste", age: "32", gender: "Femme", profession: "Journaliste d'investigation", appearance: "Cheveux courts, manteau sombre trop grand, hérité de son père.", personality: "Méthodique, obstinée, peu bavarde.", motivation: "Comprendre ce qui est réellement arrivé à son père.", fear: "Découvrir que son père n'était pas l'homme qu'elle croyait.", flaw: "Ne fait confiance à personne.", secret: "A quitté Port-Brume après une dispute avec son père, la veille de sa disparition.", arc: "Apprend à accepter une vérité imparfaite.", voice: "Phrases courtes, questions directes.", notes: "" },
      { id: "character-jonas", name: "Jonas Keller", firstName: "Jonas", lastName: "Keller", role: "Allié ambigu", age: "33", gender: "Homme", profession: "Pilote du port", appearance: "Grand, ciré jaune, mains abîmées.", personality: "Loyal, fuyant quand on le questionne.", motivation: "Protéger sa famille, compromise dans le trafic.", fear: "Que Camille découvre le rôle de son propre père.", flaw: "Ment par omission.", secret: "Son père, l'ancien capitaine du port, a signé le faux rapport de naufrage.", arc: "Finit par dire la vérité, trop tard.", voice: "Détourne les questions, humour sec.", notes: "" },
      { id: "character-henri", name: "Henri Dumas", firstName: "Henri", lastName: "Dumas", role: "Père disparu", age: "61 au moment de sa disparition", gender: "Homme", profession: "Gardien de phare, opérateur radio", appearance: "", personality: "Taiseux, précis.", motivation: "", fear: "", flaw: "", secret: "Enregistrait les communications du port.", arc: "", voice: "", notes: "Disparu en mer en 2014." },
    ],
    locations: [
      { id: "location-phare", name: "Le phare de la Pointe", type: "Phare désaffecté", description: "Tour de granit au bout de la digue, fermée depuis 2015. La salle des cartes abrite encore l'ancienne radio.", atmosphere: "Humide, venteux, odeur de rouille.", history: "Station d'écoute pendant la guerre.", rules: "On n'y accède qu'à marée basse.", notes: "" },
      { id: "location-capitainerie", name: "La capitainerie", type: "Bâtiment administratif", description: "Archives au sous-sol, registres des entrées et sorties du port.", atmosphere: "Néons, carton mouillé.", history: "", rules: "", notes: "" },
    ],
    plotThreads: [
      { id: "thread-signal", title: "L'origine du signal", description: "Qui émet la voix d'Henri, et depuis où ?", startChapter: 1, targetResolution: "Révélé au chapitre 18.", status: "open" },
    ],
    timelineEvents: [
      { id: "event-naufrage", label: "Disparition d'Henri Dumas", date: "12 novembre 2014", description: "Son bateau est retrouvé vide au large.", chapterId: null, characterIds: ["character-henri"] },
    ],
    chapters: [
      {
        id: "chapter-1", number: 1, title: "La voix", summary: "Camille revient à Port-Brume et capte la voix de son père sur la radio du phare.", objective: "Installer le mystère et le deuil inachevé.", turningPoint: "La radio récite quatre chiffres.", wordTarget: 3200, status: "draft",
        scenes: [
          { id: "scene-1", title: "Minuit au phare", summary: "Camille entre dans le phare et entend le signal.", objective: "Faire entendre la voix du père.", text: SCENE_1, status: "draft", wordCount: words(SCENE_1), annotations: [] },
          { id: "scene-2", title: "Le quai", summary: "Jonas tente de la dissuader.", objective: "Montrer que Jonas cache quelque chose.", text: SCENE_2, status: "draft", wordCount: words(SCENE_2), annotations: [] },
        ],
      },
      {
        id: "chapter-2", number: 2, title: "La page arrachée", summary: "Camille fouille les archives de la capitainerie et trouve un registre mutilé.", objective: "Premier indice matériel.", turningPoint: "L'initiale K dans la marge.", wordTarget: 3000, status: "draft",
        scenes: [
          { id: "scene-3", title: "Les archives", summary: "Recherche dans les registres de 2014.", objective: "Découvrir la page arrachée.", text: SCENE_3, status: "draft", wordCount: words(SCENE_3), annotations: [] },
          { id: "scene-4", title: "Le dîner chez les Keller", summary: "Camille est invitée chez le père de Jonas, ancien capitaine du port.", objective: "Confronter Camille au suspect sans qu'elle le sache.", text: "", status: "planned", wordCount: 0, annotations: [] },
        ],
      },
      {
        id: "chapter-3", number: 3, title: "Marée basse", summary: "Camille retourne au phare de jour et trouve l'émetteur caché.", objective: "Relancer l'enquête.", turningPoint: "L'émetteur est alimenté depuis la capitainerie.", wordTarget: 3400, status: "planned",
        scenes: [
          { id: "scene-5", title: "La digue", summary: "Traversée à marée basse.", objective: "Tension physique.", text: "", status: "planned", wordCount: 0, annotations: [] },
        ],
      },
    ],
  };
  project.wordCount = project.chapters.flatMap((chapter) => chapter.scenes).reduce((sum, scene) => sum + scene.wordCount, 0);
  return { ...project, ...overrides };
}
