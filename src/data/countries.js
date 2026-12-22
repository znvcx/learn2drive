// Règles d'accompagnement par pays : un rappel pratique, daté et sourcé, pas un texte de loi.
// À relire quand une règle change ; la date s'affiche dans l'application.
export const CHECKED = '2026-12';

export const COUNTRIES = {
  ch: {
    label: 'Suisse',
    rules: [
      'L’élève a son permis d’élève sur lui et la plaque L est visible à l’arrière.',
      'L’accompagnateur a 23 ans révolus et un permis de la catégorie depuis trois ans au moins, qui n’est plus à l’essai.',
      'L’accompagnateur est assis à côté et peut atteindre le frein de stationnement.',
      'Autoroute et semi-autoroute : seulement quand l’élève est prêt à passer l’examen.',
      'Permis d’élève obtenu avant 20 ans : douze mois d’attente avant l’examen pratique.',
      'Le cours de sensibilisation de huit heures se suit avant l’examen pratique.',
      'Alcool : rien, ni pour l’élève ni pour l’accompagnateur.',
      'Les courses d’apprentissage ne sont valables qu’en Suisse.',
    ],
    waitMonths: 12,
    waitNote: 'si le permis d’élève a été obtenu avant 20 ans',
    targetKm: 3000,
    source: { label: 'ch.ch, obtention du permis', url: 'https://www.ch.ch/fr/circulation-et-vehicules/permis-de-conduire/obtention-du-permis-de-conduire/' },
  },
  fr: {
    label: 'France',
    rules: [
      'La conduite accompagnée commence après la formation initiale en auto-école et un rendez-vous préalable avec un accompagnateur.',
      'L’accompagnateur a le permis B depuis cinq ans au moins, sans retrait durant cette période, et s’assoit à l’avant.',
      'L’assureur a donné son accord écrit.',
      'Le signe distinctif est à l’arrière gauche de la voiture.',
      'À bord : carte grise, attestation d’inscription au permis de l’élève, permis de l’accompagnateur.',
      'Vitesses : 110 au lieu de 130 sur autoroute, 100 sur les autres autoroutes et les routes à chaussées séparées, 80 ailleurs, 50 en agglomération.',
      'Un an et 3 000 km au minimum, uniquement en France.',
    ],
    waitMonths: 12,
    targetKm: 3000,
    source: { label: 'service-public.gouv.fr, conduite accompagnée', url: 'https://www.service-public.gouv.fr/particuliers/vosdroits/F2826' },
  },
  be: {
    label: 'Belgique',
    rules: [
      'L’élève a son permis provisoire sur lui et le signe L est visible à l’arrière.',
      'Le guide a le permis B depuis huit ans au moins et figure sur le permis provisoire.',
      'La durée minimale du stage et les autres conditions dépendent de la région : vérifie-les auprès de la tienne.',
    ],
    source: { label: 'mobilit.belgium.be', url: 'https://mobilit.belgium.be/fr' },
  },
  other: {
    label: 'Autre pays',
    rules: [
      'Vérifie qui a le droit d’accompagner, depuis combien d’années de permis, et sur quelles routes.',
      'Vérifie le signe à mettre sur la voiture et les papiers à emporter.',
      'Préviens ton assurance avant la première sortie.',
    ],
  },
};
