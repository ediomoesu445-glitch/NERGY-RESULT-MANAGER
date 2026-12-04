// Name pools for generated students and parents. Abuja schools draw from every
// region, so names are mixed across groups by rough weight.

type Pool = { weight: number; male: string[]; female: string[]; surnames: string[] };

export const NAME_POOLS: Record<string, Pool> = {
  yoruba: {
    weight: 22,
    male: ["Adebayo", "Oluwaseun", "Tunde", "Femi", "Ayodele", "Kayode", "Damilare", "Olumide", "Babatunde", "Segun", "Tobiloba", "Ifeoluwa", "Gbenga", "Opeyemi"],
    female: ["Funmilayo", "Adunni", "Yetunde", "Titilayo", "Bukola", "Folasade", "Oluwatoyin", "Morenike", "Abimbola", "Temitope", "Damilola", "Omolara", "Ayomide", "Simisola"],
    surnames: ["Adeyemi", "Ogunleye", "Balogun", "Olawale", "Afolabi", "Oyelaran", "Adeleke", "Ogundipe", "Fashola", "Akinwale", "Oyebanji", "Adesanya", "Olaniyan", "Ojo"],
  },
  igbo: {
    weight: 22,
    male: ["Chinedu", "Emeka", "Obinna", "Ikenna", "Chukwuemeka", "Kelechi", "Uchenna", "Nnamdi", "Chidi", "Ebuka", "Somtochukwu", "Tochukwu", "Chibuike", "Arinze"],
    female: ["Ngozi", "Adaeze", "Chiamaka", "Ifeoma", "Nneka", "Uchechi", "Chinwe", "Amarachi", "Ebere", "Kosisochukwu", "Chidinma", "Oluchi", "Ogechi", "Somadina"],
    surnames: ["Okafor", "Nwosu", "Okonkwo", "Eze", "Nwachukwu", "Obi", "Okeke", "Onyekachi", "Ugwu", "Anozie", "Chukwu", "Okoro", "Nnadi", "Ezeh"],
  },
  hausa: {
    weight: 20,
    male: ["Ibrahim", "Abubakar", "Musa", "Yusuf", "Aminu", "Sani", "Usman", "Abdullahi", "Haruna", "Bashir", "Kabiru", "Umar", "Nasiru", "Muhammad"],
    female: ["Hauwa", "Aisha", "Fatima", "Zainab", "Hadiza", "Maryam", "Rukayya", "Safiya", "Halima", "Amina", "Khadija", "Bilkisu", "Asma'u", "Hafsat"],
    surnames: ["Abdullahi", "Bello", "Garba", "Usman", "Mohammed", "Danjuma", "Shehu", "Lawal", "Sule", "Bala", "Aliyu", "Yakubu", "Tanko", "Idris"],
  },
  efik: {
    weight: 7,
    male: ["Effiong", "Etim", "Okon", "Bassey", "Udo", "Edet", "Akpan", "Inyang", "Asuquo", "Ekpo"],
    female: ["Ekaette", "Arit", "Uduak", "Imaobong", "Nkoyo", "Ima", "Eno", "Mfon", "Itoro", "Affiong"],
    surnames: ["Etim", "Bassey", "Okon", "Effiong", "Udoh", "Akpan", "Ekanem", "Inyang", "Essien", "Umoh"],
  },
  tiv: {
    weight: 6,
    male: ["Terver", "Aondona", "Msughter", "Tersoo", "Iorwuese", "Sesugh", "Doosuur", "Fanen"],
    female: ["Mnena", "Dooshima", "Mwuese", "Nguavese", "Ngodoo", "Aondohemba", "Seember", "Wuese"],
    surnames: ["Iorliam", "Tyav", "Aondoakaa", "Gbor", "Ikyaa", "Orngu", "Tsav", "Akaahan"],
  },
  edo: {
    weight: 6,
    male: ["Osagie", "Osaro", "Efosa", "Ehigie", "Omoruyi", "Uyi", "Izegbe", "Osahon"],
    female: ["Ese", "Osas", "Eki", "Itohan", "Ivie", "Omosede", "Adesuwa", "Efe"],
    surnames: ["Omoregie", "Osagie", "Igbinedion", "Ehigiator", "Aigbe", "Osawe", "Obasuyi", "Imade"],
  },
  ijaw: {
    weight: 5,
    male: ["Ebiye", "Tonye", "Preye", "Timi", "Boma", "Ebi", "Ayebatari", "Diepreye"],
    female: ["Ebiere", "Tari", "Ebimobowei", "Preye", "Boma", "Timipre", "Ebiakpo", "Seiyefa"],
    surnames: ["Tonye", "Amakiri", "Ebiere", "Kemebradikumo", "Dikibo", "Preboye", "Ogbotobo", "Briggs"],
  },
  urhobo: {
    weight: 4,
    male: ["Oghenekaro", "Ejiro", "Onome", "Efe", "Oghenerukevwe", "Akpo", "Ovie", "Tega"],
    female: ["Oghenetega", "Onome", "Ejiro", "Mamuyovwi", "Oghenefejiro", "Rukevwe", "Ese", "Akpevwe"],
    surnames: ["Okpako", "Ovie", "Onoriode", "Erhabor", "Edewor", "Ighodaro", "Ufuoma", "Akpobome"],
  },
  nupe: {
    weight: 4,
    male: ["Ndagi", "Jiya", "Ndako", "Baba", "Mohammed", "Gana", "Saba", "Tsado"],
    female: ["Nnadzwa", "Fatima", "Hajara", "Nana", "Zaliha", "Hauwa", "Ladi", "Nnafu"],
    surnames: ["Ndagi", "Jiya", "Kolo", "Gana", "Ndayako", "Etsu", "Kpotun", "Nma"],
  },
  igala: {
    weight: 4,
    male: ["Ojonugwa", "Ojochide", "Ameh", "Ocholi", "Enemona", "Itodo", "Ojo", "Ugbede"],
    female: ["Ojonoka", "Ufedo", "Ene", "Ladi", "Ojochenemi", "Ugbedeojo", "Ojone", "Alice"],
    surnames: ["Ameh", "Idakwo", "Ocholi", "Attah", "Ajogwu", "Itodo", "Onoja", "Abah"],
  },
};

export const HOUSES = ["Aso", "Zuma", "Niger", "Benue"];
