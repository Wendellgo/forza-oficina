// Modelos comuns no Brasil e o formato de cada um. Quem não está na lista, a pessoa escolhe na hora.
export const FORMATOS = { hatch: 'Hatch', sedan: 'Sedã', suv: 'SUV', picape: 'Picape / caminhonete', van: 'Van' } as const;
export type Formato = keyof typeof FORMATOS;

const LISTA: Record<Formato, string> = {
  hatch: 'Onix, HB20, Gol, Polo, Argo, Mobi, Kwid, Sandero, Ka, Uno, Palio, Fox, Up, Fiesta, Yaris Hatch, 208, C3, March, Celta, Corsa, Fit, Golf, Punto, City Hatch, Etios',
  sedan: 'Onix Plus, HB20S, Virtus, Voyage, Cronos, Prisma, Logan, Ka Sedan, Siena, Grand Siena, Corolla, Civic, City, Versa, Yaris Sedan, Sentra, Cruze, Jetta, Cobalt, Classic',
  suv: 'Compass, Renegade, Creta, Tracker, T-Cross, Nivus, Taos, Kicks, HR-V, WR-V, Corolla Cross, Pulse, Fastback, Duster, Captur, Kardian, EcoSport, 2008, C4 Cactus, Tiggo, Commander, Tiguan, RAV4, SW4, Trailblazer',
  picape: 'Strada, Toro, Saveiro, Montana, Oroch, S10, Hilux, Ranger, Amarok, L200, Frontier, Rampage, Maverick, F-250, Courier',
  van: 'Master, Sprinter, Ducato, Transit, Kombi, Doblò, Kangoo, Partner, Fiorino, Boxer, Jumper, Expert, Spin',
};

export const MODELOS = (Object.keys(LISTA) as Formato[]).flatMap((formato) => LISTA[formato].split(', ').map((nome) => ({ nome, formato })));

const limpo = (s: string) => ' ' + s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, ' ').trim() + ' ';

// O nome mais longo ganha: "Onix Plus" antes de "Onix", "Corolla Cross" antes de "Corolla".
export function formatoDe(texto: string): Formato | null {
  const t = limpo(texto);
  return [...MODELOS].sort((a, b) => b.nome.length - a.nome.length).find((m) => t.includes(limpo(m.nome)))?.formato ?? null;
}
