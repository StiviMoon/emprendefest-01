// Plano de la feria: qué negocios van en cada carpa y dónde va la tarima.
// Cuando se sepa el orden real, solo se cambia este archivo (el mapa 2D y el 3D se acomodan solos).
//
// carpas: una lista por carpa, en orden desde la tarima (o desde el inicio si la tarima va al final).
//   · Las carpas impares quedan a la izquierda del sendero y las pares a la derecha, una frente a otra.
//   · Cada carpa lleva 1, 2 o 3 negocios ([] = carpa vacía). El número de puesto sale de este orden.
//   · Se usa el "id" de src/data/emprendimientos.json. Un negocio que no esté aquí se agrega al final.
// tarima: "inicio" (antes de la primera carpa) o "final" (después de la última, mirando hacia las carpas).
// mover_metros: corre toda la feria a lo largo del separador (+ hacia donde avanza la fila, − hacia atrás).
//   0 = el tramo con más espacio, que se calcula solo.

export const PLANO = {
  tarima: "inicio",
  mover_metros: 0,
  carpas: [
    ["humodelbarrio", "productomitierra"],                 // carpa 1: Humo del Barrio · Producto mi tierra
    ["evorafit", "lauuaccesorioss"],                       // carpa 2: EVORA FIT · Lauu accesorioss
    ["gomitasenchiladaslasmona", "prietodorecasadelujo"],  // carpa 3: Gomitas enchiladas las monas · Prieto Doré casa de lujo
    ["cafevalu", "sandyvariedades"],                       // carpa 4: Café Valú · Sandy Variedades
    ["boutiquekatherinefajardo", "dulcevaquita"],          // carpa 5: Boutique Katherine Fajardo · Dulce Vaquita
    ["frozenblue", "artbijoujoyeriaartesanal"],            // carpa 6: Frozen Blue · ART-BIJOU, joyeria artesanal.
    ["juguteriasagalu", "chorizasoparrillero"],            // carpa 7: JUGUTERIA SAGALU · Chorizaso Parrillero
    ["cracksstore", "creacionesnana"],                     // carpa 8: Cracks Store · Creaciones Nana
    ["velasvibras", "agata"],                              // carpa 9: VELAS VIBRAS · Ágata
    ["aranasaswimsuits", "auradrink"],                     // carpa 10: Aranasa Swimsuits · Aura Drink
    ["sagacaccesorios", "infinitybikeyumbo"],              // carpa 11: Sagac Accesorios · Infinity Bike Yumbo
    ["encantoboutique", "colchonesplumoon"],               // carpa 12: Encanto boutique · Colchones Plumoon
    ["laartistabakery", "pijamamarinaclothing"],           // carpa 13: La artista bakery · PIJAMA MARINA CLOTHING
    ["dtitaalnatural", "castanacosecha"],                  // carpa 14: D'TITA AL NATURAL · Castaña & Cosecha
    ["koapo", "445tienda"],                                // carpa 15: Koapo · 445 TIENDA
    ["vgaccesorios", "anliss"],                            // carpa 16: VG accesorios · Anliss
    ["detallesamoresyalgomas", "vineriasegundadejuan"],    // carpa 17: Detalles, Amores Y Algo Más · Vinería Segunda de Juan
    ["vinosluluymas", "vivantacoleccion"],                 // carpa 18: Vinos lulú y más · Vivanta Colección
    ["volverati", "florecetiendacristiana"],               // carpa 19: Volver a Ti · FLORECE TIENDA CRISTIANA
    ["xiomaracrbeautystudio", "artesanitasyumbo"],         // carpa 20: Xiomara CR Beauty Studio · ARTESANITAS YUMBO
    ["quoerochicharrons", "almiajaboneriaartesanal"],      // carpa 21: Quoero chicharrons · ALMÍA Jaboneria Artesanal
    ["caliedicionlujos", "obleaslusam"],                   // carpa 22: Caliedicionlujos · Obleas Lu&Sam
    ["granizados3amigos", "meencantaaqui"],                // carpa 23: GRANIZADOS 3 AMIGOS · Me encanta aquí
    ["dvisionary", "vckvinosartesanales"],                 // carpa 24: DVISIONARY · VCK VINOS ARTESANALES
    ["anisycanelareposteriatra", "kekacordoba"],           // carpa 25: Anís y canela repostería tradicional y funcional · Keka cordoba
    ["isabellasdetallesparanin", "valledelantojo"],        // carpa 26: Isabella's detalles para niñas · Valle del Antojo
    ["variedadesydetallesbuyuk", "glamorousmakeup15"],     // carpa 27: Variedades y detalles Büyük · Glamorous_makeup15
    ["foodpets", "calendulakruzt"],                        // carpa 28: Foodpets · Caléndula KRÜZT
    ["mimospetahouse", "miniusafashionbaby"],              // carpa 29: Mimos peta house · MiniUSAFashion/BABY
    ["lamerchisdondedanny", "dannyricuras"],               // carpa 30: LA MERCHIS - DONDE DANNY · Danny ricuras
    ["darnellyramirez", "nativaejemploestefania"],         // carpa 31: Darnelly Ramirez · Nativa ejemplo Estefanía
    ["shopperamericano", "cieloencucharita"],              // carpa 32: Shopperamericano · Cielo en cucharita
    ["nativaa", "variedadesalury"],                        // carpa 33: NATIVAA · Variedades Alury
    ["kaisaodontologia", "carloscontrerasfotografi"],      // carpa 34: KAISA Odontologia · CARLOS CONTRERAS Fotografia
    ["xciencemarket", "nanisropayaccesorios"],             // carpa 35: XCIENCE MARKET · Nanis Ropa y Accesorios
    ["enigmaperfumeria", "worldpassagencia"],              // carpa 36: Enigma perfumería · WORLD PASS AGENCIA
    ["tempturban", "ombliburguer"],                        // carpa 37: Tempt urban · Ombliburguer (inscritos el 3 y 4-dic)
  ],
};
