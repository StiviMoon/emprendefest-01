// Plano de la feria: qué negocios van en cada carpa y dónde queda cada carpa.
// Cuando cambie el orden, solo se cambia este archivo (el mapa 2D y el 3D se acomodan solos).
//
// Vista desde la tarima, mirando hacia el sendero:
//
//          30 ··· 17 16  I            I = puesto independiente
//   TARIMA  15                         15 = carpa frente a la tarima, en medio del sendero
//           1  2  3 ··· 14     31      31 = carpa al final, en medio (el sendero se abre en Y)
//
// · derecha: carpas 1, 2, 3… desde la tarima. izquierda: el puesto independiente y luego las carpas
//   16, 17… (la fila derecha arranca a la altura de la 16).
// · Todas las carpas miden lo mismo (CARPA en src/config.js); sus 1 a 4 puestos se reparten adentro.
// · Cada puesto es el "id" de src/data/emprendimientos.json, o:
//     "nuevo:Nombre" → puesto reservado para alguien que aún no está inscrito (la carpa guarda su espacio);
//     ""             → puesto libre.
// · Un negocio inscrito que no esté en el plano queda después de la carpa 31 (carpas 32, 33…).
// tarima: "inicio" (la tarima al comienzo del sendero) o "final".
// mover_metros: corre toda la feria a lo largo del separador (+ hacia donde avanza la fila, − hacia atrás).

export const PLANO = {
  tarima: "inicio",
  mover_metros: 0,

  // Carpa 15: frente a la tarima, en medio del sendero
  frente_tarima: ["calendulakruzt", "enigmaperfumeria"],

  derecha: [
    ["lauuaccesorioss", "vivantacoleccion"],                                       // 1
    ["boutiquekatherinefajardo", "shopperamericano"],                              // 2
    ["nuevo:Daysaik", "cracksstore"],                                              // 3
    ["creacionesnana", "carloscontrerasfotografi"],                                // 4
    ["valledelantojo", "nuevo:Nordebi accesorios"],                                // 5
    ["nuevo:Irid 3D Estudio", "nanisropayaccesorios"],                             // 6
    ["variedadesalury", "artbijoujoyeriaartesanal"],                               // 7
    ["colchonesplumoon"],                                                          // 8
    ["dtitaalnatural", "variedadesydetallesbuyuk"],                                // 9
    ["nuevo:Shakely", "castanacosecha"],                                           // 10
    ["laartistabakery", "nuevo:Canapé pan y tortas"],                              // 11
    ["nuevo:Guabinas Café Bar", "vineriasegundadejuan"],                           // 12
    ["nuevo:Rancho", "humodelbarrio"],                                             // 13
    ["xiomaracrbeautystudio", "nativaa"],                                          // 14
  ],

  // Puesto independiente: el primero de la fila izquierda, antes de la carpa 16
  independiente: ["gomitasenchiladaslasmona"],

  izquierda: [
    ["almiajaboneriaartesanal", ""],                                                                  // 16
    ["sagacaccesorios", "glamorousmakeup15", "kekacordoba", "nuevo:Distribuidora Expresión"],         // 17
    ["cafevalu", "nuevo:Oh Cakes", "nuevo:Lizeth_store 22", "florecetiendacristiana"],                // 18
    ["pijamamarinaclothing", "445tienda", "prietodorecasadelujo", "dvisionary"],                      // 19
    ["vckvinosartesanales", "volverati", "evorafit", "artesanitasyumbo"],                             // 20
    ["anliss", "nuevo:Isariann Books", "volverati", "cieloencucharita"],                              // 21
    ["encantoboutique", "vinosluluymas", "nuevo:Katalina Campo Accesorios", "caliedicionlujos"],      // 22
    ["infinitybikeyumbo", "foodpets", "obleaslusam"],                                                 // 23
    ["isabellasdetallesparanin", "detallesamoresyalgomas", "dulcevaquita", "vgaccesorios"],           // 24
    ["nuevo:Maná", "productomitierra", "aranasaswimsuits"],                                           // 25
    ["meencantaaqui", "nuevo:Winfi Store"],                                                           // 26
    ["frozenblue", "juguteriasagalu", "granizados3amigos"],                                           // 27
    ["quoerochicharrons", "velasvibras", "nuevo:Esencia Rosa"],                                       // 28
    ["auradrink"],                                                                                    // 29
    ["dannyricuras", "nuevo:Telecomunicaciones"],                                                     // 30
  ],

  // Carpa 31: al final del sendero, en medio (la fila se abre en Y)
  final: ["nuevo:Zona Sport 8", "mimospetahouse"],
};
