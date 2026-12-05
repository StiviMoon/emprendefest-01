// Configuración general de la feria. Cambia aquí los textos y las categorías.

export const FERIA = {
  nombre: 'Feria Emprendedora Guabinas',
  lugar: 'Paseo central de la Carrera 20B',
  mensajeWhatsApp: (negocio) => `Hola ${negocio}, te vi en el mapa de la Feria Guabinas.`,
};

// Categorías: la clave es la que se usa en emprendimientos.json ("cat").
// El color de cada una está en src/styles.css (--cat-<clave>).
export const CATS = {
  comida:   { label:'Comida y bebidas' },
  moda:     { label:'Moda y accesorios' },
  belleza:  { label:'Belleza y cuidado' },
  tienda:   { label:'Regalos y artesanías' },
  servicios:{ label:'Hogar y servicios' },
};

// Tamaños en metros
export const CARPA = { ancho: 6, fondo: 4, separacion: 1.2 };   // ancho y fondo de cada carpa (le caben 1 a 4 puestos) y espacio entre carpas
export const TARIMA = { ancho: 12, fondo: 7 };
export const SENDERO_ANCHO = 5;
