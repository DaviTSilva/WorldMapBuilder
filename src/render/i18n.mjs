// Legend vocabulary in the map's language (meta.language). Any entry can be overridden per map with
// meta.legendLabels, e.g. { "pass": "Desfiladeiro" }; unknown languages fall back to English.
const LEGEND = {
  en: {
    legend: 'Legend',
    capital: 'Capital',
    city: 'City',
    border: 'International border',
    protectorate: 'Protectorate',
    colony: 'Colony',
    disputed: 'Disputed',
    pass: 'Mountain pass',
    volcano: 'Volcano',
  },
  pt: {
    legend: 'Legenda',
    capital: 'Capital',
    city: 'Cidade',
    border: 'Fronteira internacional',
    protectorate: 'Protetorado',
    colony: 'Colônia',
    disputed: 'Disputado',
    pass: 'Passo de montanha',
    volcano: 'Vulcão',
  },
  es: {
    legend: 'Leyenda',
    capital: 'Capital',
    city: 'Ciudad',
    border: 'Frontera internacional',
    protectorate: 'Protectorado',
    colony: 'Colonia',
    disputed: 'Disputado',
    pass: 'Paso de montaña',
    volcano: 'Volcán',
  },
  fr: {
    legend: 'Légende',
    capital: 'Capitale',
    city: 'Ville',
    border: 'Frontière internationale',
    protectorate: 'Protectorat',
    colony: 'Colonie',
    disputed: 'Contesté',
    pass: 'Col de montagne',
    volcano: 'Volcan',
  },
  de: {
    legend: 'Legende',
    capital: 'Hauptstadt',
    city: 'Stadt',
    border: 'Staatsgrenze',
    protectorate: 'Protektorat',
    colony: 'Kolonie',
    disputed: 'Umstritten',
    pass: 'Gebirgspass',
    volcano: 'Vulkan',
  },
  it: {
    legend: 'Legenda',
    capital: 'Capitale',
    city: 'Città',
    border: 'Confine internazionale',
    protectorate: 'Protettorato',
    colony: 'Colonia',
    disputed: 'Conteso',
    pass: 'Passo montano',
    volcano: 'Vulcano',
  },
};

/** Returns a translator `t(key)` for a BCP-47 language code such as "pt-BR". */
export function legendTranslator(language, overrides) {
  const table =
    LEGEND[
      String(language || 'en')
        .slice(0, 2)
        .toLowerCase()
    ] || LEGEND.en;
  return key => overrides?.[key] || table[key];
}
