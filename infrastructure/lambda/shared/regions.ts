export const REGION_MAPPING: Record<string, string[]> = {
  "Central Auckland": [
    "cbd", "central", "ponsonby", "parnell", "newmarket", "mt eden", "mount eden", 
    "britomart", "viaduct", "wynyard", "epsom", "grey lynn", "pt chev", "point chevalier", 
    "mt albert", "mount albert", "mission bay", "st heliers", "remuera", "onehunga", 
    "ellerslie", "greenlane", "kingsland", "grafton", "newton", "freemans bay", 
    "herne bay", "sylvia park", "sandringham", "balmoral", "avondale", "meadowbank", 
    "glendowie", "kohimarama", "orakei", "panmure", "mt wellington", "mount wellington",
    "mt roskill", "mount roskill", "silo park", "auckland museum", "artspace",
    "aotea centre", "aotea square", "kiri te kanawa", "asb waterfront", "waterfront theatre",
    "western springs", "coyle park", "auckland zoo", "zoo", "tumeke cycle", "st andrews presbyterian",
    "waitemata", "waitematā", "albert-eden", "puketapapa", "puketāpapa", "maungakiekie",
    "auckland art gallery", "toi o tamaki", "toi o tāmaki", "maritime museum", "auckland domain", "richmond rd"
  ],
  "North Shore": [
    "north shore", "takapuna", "albany", "devonport", "milford", "birkenhead", 
    "glenfield", "northcote", "browns bay", "wairau", "castor bay", "mokoia",
    "beach haven", "sunnynook", "rothesay", "orewa", "ōrewa", "whangaparaoa", "whangaparāoa", "silverdale", 
    "mairangi bay", "mairangi", "campbells bay", "torbay", "hillcrest", "northcross",
    "warkworth", "matakana", "snells beach", "wellsford", "stanley point",
    "bruce mason", "bruce mason centre", "aicken reserve", "deep creek", "waiake", "mairangi arts",
    "kaipatiki", "kaipātiki", "upper harbour", "rodney", "hibiscus"
  ],
  "West Auckland": [
    "west auckland", "henderson", "titirangi", "new lynn", "massey", "te atatu", "te atatū", 
    "hobsonville", "kumeu", "kumeū", "piha", "glen eden", "kelston", "huapai", "muriwai",
    "swanson", "ranui", "rānui", "waitakere", "waitākere", "blockhouse bay", "whenuapai", "te henga",
    "helensville", "parakai", "riverhead", "taupaki", "whau", "corban estate", "te uru",
    "waimauku", "ecomatters"
  ],
  "South Auckland": [
    "south auckland", "manukau", "papatoetoe", "papatoetōe", "mangere", "māngere", "manurewa", "papakura", 
    "pukekohe", "otahuhu", "ōtāhuhu", "takanini", "tākanini", "karaka", "weymouth", "wiri", "franklin",
    "drury", "mangere bridge", "māngere bridge", "otara", "ōtara", "waiuku", "pokeno", "pōkeno", "tuakau", "clarks beach",
    "sir edmund hillary", "papakura library", "botanic gardens", "auckland botanic", "totara park", "tōtara park"
  ],
  "East Auckland": [
    "east auckland", "howick", "pakuranga", "botany", "flat bush", "half moon bay", 
    "clevedon", "dannemora", "highland park", "bucklands beach", "whitford",
    "maraetai", "beachlands", "sunnyhills", "farm cove"
  ],
  "Waiheke Island": [
    "waiheke", "oneroa", "onetangi", "surfdale", "ostend", "matiatia"
  ]
};

/**
 * Maps a specific location summary, ward tag, or address to an Auckland macro region.
 */
export function mapToMacroRegion(locationSummary?: string, wardTag?: string): string {
  const combined = `${locationSummary || ''} ${wardTag || ''}`.toLowerCase();
  if (!combined.trim()) return "Unknown";

  for (const [region, keywords] of Object.entries(REGION_MAPPING)) {
    if (keywords.some(kw => combined.includes(kw))) {
      return region;
    }
  }

  // Regionwide events typically apply across Auckland central and all wards
  if (combined.includes('regionwide') || combined.includes('auckland-wide')) {
    return "Central Auckland";
  }

  return "Unknown";
}
