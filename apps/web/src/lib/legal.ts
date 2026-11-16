import type { Lang } from './i18n';

/**
 * Textos legales de SP Gestión Escolar (política de privacidad y términos de uso).
 *
 * BORRADOR redactado el 16-11-2026: debe revisarlo un abogado en Ecuador y en Italia antes de usarse
 * con datos reales. Lo que va entre corchetes [así] son datos del proveedor que aún faltan; la página
 * los resalta para que no pasen desapercibidos. Al completarlos, quita los corchetes.
 *
 * Un bloque es un párrafo (string) o una lista (string[]).
 */
export type LegalBlock = string | string[];
export type LegalSection = { title: string; body: LegalBlock[] };
export type LegalDoc = { title: string; intro: string; updated: string; sections: LegalSection[] };
export type LegalKind = 'privacy' | 'terms';

const UPDATED_ES = '16 de noviembre de 2026';
const UPDATED_IT = '16 novembre 2026';

const privacyEs: LegalDoc = {
  title: 'Política de privacidad',
  updated: UPDATED_ES,
  intro:
    'SP Gestión Escolar es la plataforma que usa tu institución educativa para llevar la asistencia, las tareas, las calificaciones y el boletín. Aquí explicamos qué datos se guardan, para qué, quién puede verlos y qué derechos tienes.',
  sections: [
    {
      title: 'Quién es responsable de tus datos',
      body: [
        'La institución educativa que te creó la cuenta (escuela, colegio o unidad educativa) es la responsable del tratamiento: decide qué datos se registran y para qué se usan dentro de su actividad educativa.',
        'SP Gestión Escolar, operado por [razón social del proveedor], con domicilio en [dirección del proveedor] e identificación [RUC / Partita IVA], actúa como encargado del tratamiento: guarda y procesa los datos por cuenta de la institución, siguiendo sus instrucciones y el contrato firmado con ella.',
        'Para dudas sobre tus datos, escribe primero a tu institución. También puedes contactarnos en [correo de privacidad del proveedor].',
      ],
    },
    {
      title: 'Qué datos guardamos',
      body: [
        [
          'Identificación y cuenta: nombres, apellidos, correo, rol en la institución y la contraseña, que se guarda cifrada (nunca en texto legible).',
          'Vida académica: año lectivo, curso, matrícula, materias, docentes asignados, calificaciones, promedios, conducta y boletines.',
          'Asistencia: presencias, faltas, atrasos y salidas anticipadas, y los justificativos con los documentos adjuntos que presentes. Un certificado médico puede contener datos de salud, que reciben protección reforzada.',
          'Tareas: enunciados, entregas, archivos subidos, calificaciones y comentarios del docente.',
          'Familia: el vínculo entre cada representante y el estudiante que representa.',
          'Datos técnicos de la sesión: fecha de inicio de sesión y una cookie necesaria para mantenerla abierta.',
        ],
        'No pedimos ni guardamos datos que la institución no necesite para su labor educativa.',
      ],
    },
    {
      title: 'Para qué los usamos',
      body: [
        [
          'Registrar y consultar la asistencia, las tareas y las calificaciones.',
          'Calcular promedios y generar el boletín con las reglas de evaluación de Ecuador o de Italia.',
          'Permitir que las familias sigan el progreso de sus representados.',
          'Mantener la seguridad de la plataforma y dar soporte técnico.',
        ],
        'No usamos tus datos para publicidad, no los vendemos y no creamos perfiles comerciales.',
      ],
    },
    {
      title: 'Base legal',
      body: [
        'El tratamiento se apoya en la prestación del servicio educativo y en las obligaciones legales de la institución (registro de asistencia, evaluación y archivo académico). En las instituciones públicas, también en el interés público de la educación.',
        'En Ecuador se aplica la Ley Orgánica de Protección de Datos Personales. En Italia se aplican el Reglamento General de Protección de Datos de la Unión Europea (RGPD) y el Código italiano en materia de protección de datos personales.',
        'Los datos de salud que aparezcan en un justificativo solo se usan para validar la ausencia.',
      ],
    },
    {
      title: 'Datos de niños, niñas y adolescentes',
      body: [
        'La mayoría de estudiantes son menores de edad. Sus cuentas las crea la institución y sus datos se tratan con protección reforzada: solo para fines educativos y solo visibles para las personas que los necesitan.',
        'Los representantes pueden consultar la información de sus representados y ejercer sus derechos en su nombre.',
      ],
    },
    {
      title: 'Quién puede ver tus datos',
      body: [
        [
          'Dirección de la institución: los datos de su propia institución.',
          'Docentes: solo los cursos y materias que tienen asignados.',
          'Representantes: solo la información de sus representados.',
          'Estudiantes: solo su propia información.',
          'Administración de la plataforma: solo cuando hace falta para soporte técnico o seguridad.',
        ],
        'Cada institución está separada de las demás: ninguna puede ver los datos de otra.',
        'Para alojar la plataforma usamos estos proveedores, que actúan como subencargados con las mismas obligaciones de confidencialidad: [lista de proveedores de alojamiento y almacenamiento].',
      ],
    },
    {
      title: 'Dónde se guardan',
      body: [
        'Los datos se alojan en servidores ubicados en [país o región de los servidores].',
        'Si en algún caso se transfieren fuera de Ecuador o del Espacio Económico Europeo, se hará solo con las garantías que exige la ley, como cláusulas contractuales tipo.',
      ],
    },
    {
      title: 'Cuánto tiempo los conservamos',
      body: [
        'Mientras la institución use la plataforma y durante el tiempo que la ley le exija conservar el archivo académico.',
        'Si la institución deja el servicio, le devolvemos sus datos y los eliminamos de nuestros sistemas en un plazo de [número] días, salvo que la ley nos obligue a conservarlos.',
      ],
    },
    {
      title: 'Cómo protegemos tus datos',
      body: [
        [
          'Contraseñas cifradas con un algoritmo resistente a ataques de fuerza bruta.',
          'Sesiones de corta duración que se renuevan de forma segura y se cierran al detectar un uso indebido.',
          'Permisos por rol: cada persona ve solo lo que le corresponde.',
          'Separación de datos entre instituciones.',
        ],
        'Si ocurre un incidente de seguridad que afecte a tus datos, lo comunicaremos a la institución y a la autoridad competente en los plazos que fija la ley.',
      ],
    },
    {
      title: 'Cookies',
      body: [
        'Usamos una sola cookie, estrictamente necesaria para mantener tu sesión abierta de forma segura. No usamos cookies de publicidad ni de análisis, por eso no te pedimos consentimiento para ellas.',
      ],
    },
    {
      title: 'Tus derechos',
      body: [
        'Puedes pedir el acceso a tus datos, su rectificación o actualización, su eliminación, la limitación u oposición a su tratamiento y la portabilidad, en los términos que reconoce la ley.',
        'Escribe a tu institución o a [correo de privacidad del proveedor]. Respondemos en los plazos legales y, si la petición corresponde a la institución, se la trasladamos.',
        'Si crees que no se respetan tus derechos, puedes presentar una reclamación ante la Superintendencia de Protección de Datos Personales (Ecuador) o ante el Garante per la protezione dei dati personali (Italia).',
      ],
    },
    {
      title: 'Cambios en esta política',
      body: [
        'Si cambiamos esta política, actualizaremos la fecha de esta página y avisaremos a las instituciones cuando el cambio sea importante.',
      ],
    },
  ],
};

const termsEs: LegalDoc = {
  title: 'Términos de uso',
  updated: UPDATED_ES,
  intro:
    'Estas condiciones regulan el uso de SP Gestión Escolar por parte del personal, los estudiantes y las familias de las instituciones que lo contratan. Al iniciar sesión las aceptas.',
  sections: [
    {
      title: 'El servicio',
      body: [
        'SP Gestión Escolar, operado por [razón social del proveedor], permite a las instituciones educativas llevar la asistencia, las tareas, las calificaciones, la conducta y el boletín de sus estudiantes, con las reglas de evaluación de Ecuador o de Italia.',
        'La relación comercial es con la institución. Tú usas la plataforma porque tu institución te dio acceso.',
      ],
    },
    {
      title: 'Tu cuenta',
      body: [
        [
          'La cuenta la crea tu institución. Es personal: no compartas tu contraseña con nadie.',
          'Si sospechas que otra persona entró con tu cuenta, cambia la contraseña y avisa a tu institución.',
          'Los estudiantes menores de edad usan la plataforma bajo la supervisión de la institución y de sus representantes.',
        ],
      ],
    },
    {
      title: 'Uso permitido',
      body: [
        'No está permitido:',
        [
          'Entrar o intentar entrar a datos que no te corresponden.',
          'Subir contenido ilícito, ofensivo o que vulnere derechos de otras personas.',
          'Subir archivos con virus o programas dañinos.',
          'Intentar vulnerar la seguridad de la plataforma o sobrecargarla a propósito.',
          'Usar los datos de estudiantes o familias para fines ajenos a la labor educativa.',
        ],
      ],
    },
    {
      title: 'Calificaciones y registros',
      body: [
        'Las calificaciones, la asistencia y la conducta las registra el personal de la institución, que es responsable de su exactitud. La plataforma calcula promedios y resultados con las reglas configuradas para cada país.',
        'Si no estás de acuerdo con una nota o un registro, dirígete a tu institución.',
      ],
    },
    {
      title: 'Archivos que subes',
      body: [
        'Las tareas y documentos que subes siguen siendo tuyos. Nos autorizas a guardarlos y mostrarlos a las personas de tu institución que deben verlos, solo para prestar el servicio.',
      ],
    },
    {
      title: 'Disponibilidad',
      body: [
        'Trabajamos para que la plataforma esté disponible y segura, pero puede haber interrupciones por mantenimiento o causas ajenas a nosotros. Cuando un mantenimiento esté programado, avisaremos con antelación a las instituciones.',
      ],
    },
    {
      title: 'Suspensión de cuentas',
      body: [
        'La institución o el proveedor pueden suspender una cuenta que incumpla estos términos o ponga en riesgo la seguridad de otros usuarios.',
      ],
    },
    {
      title: 'Responsabilidad',
      body: [
        'En la medida que la ley lo permita, el proveedor no responde por daños derivados del mal uso de la plataforma ni de datos ingresados de forma incorrecta por los usuarios. Nada en estos términos limita los derechos que la ley reconoce a los usuarios y a los consumidores.',
      ],
    },
    {
      title: 'Ley aplicable',
      body: [
        'Estos términos se rigen por la ley del país donde está la institución: Ecuador o Italia. Las controversias se someterán a los jueces competentes de ese país.',
      ],
    },
    {
      title: 'Cambios y contacto',
      body: [
        'Si cambiamos estos términos, actualizaremos la fecha de esta página. Para cualquier consulta, escribe a [correo de contacto del proveedor].',
      ],
    },
  ],
};

const privacyIt: LegalDoc = {
  title: 'Informativa sulla privacy',
  updated: UPDATED_IT,
  intro:
    'SP Gestión Escolar è la piattaforma che il tuo istituto usa per gestire presenze, compiti, voti e pagella. Qui spieghiamo quali dati vengono conservati, per quali scopi, chi può vederli e quali diritti hai.',
  sections: [
    {
      title: 'Chi è responsabile dei tuoi dati',
      body: [
        "L'istituto scolastico che ha creato il tuo account è il titolare del trattamento: decide quali dati registrare e come usarli per la propria attività educativa.",
        "SP Gestión Escolar, gestito da [ragione sociale del fornitore], con sede in [indirizzo del fornitore] e identificativo [Partita IVA / RUC], è il responsabile del trattamento: conserva ed elabora i dati per conto dell'istituto, secondo le sue istruzioni e il contratto stipulato con esso.",
        "Per domande sui tuoi dati scrivi prima al tuo istituto. Puoi contattarci anche all'indirizzo [email privacy del fornitore].",
      ],
    },
    {
      title: 'Quali dati conserviamo',
      body: [
        [
          "Identificazione e account: nome, cognome, email, ruolo nell'istituto e password, conservata cifrata (mai in chiaro).",
          'Percorso scolastico: anno scolastico, classe, iscrizione, materie, docenti assegnati, voti, medie, comportamento e pagelle.',
          'Presenze: presenze, assenze, ritardi e uscite anticipate, e le giustificazioni con i documenti allegati. Un certificato medico può contenere dati sulla salute, che ricevono una tutela rafforzata.',
          'Compiti: consegne, file caricati, valutazioni e commenti del docente.',
          'Famiglia: il collegamento tra ogni genitore o tutore e lo studente che rappresenta.',
          "Dati tecnici della sessione: data dell'accesso e un cookie necessario per mantenerla aperta.",
        ],
        "Non chiediamo né conserviamo dati che non servono all'istituto per la sua attività educativa.",
      ],
    },
    {
      title: 'Per quali scopi li usiamo',
      body: [
        [
          'Registrare e consultare presenze, compiti e voti.',
          "Calcolare le medie e generare la pagella secondo le regole di valutazione dell'Italia o dell'Ecuador.",
          'Permettere alle famiglie di seguire i progressi dei propri figli.',
          'Garantire la sicurezza della piattaforma e fornire assistenza tecnica.',
        ],
        'Non usiamo i tuoi dati per pubblicità, non li vendiamo e non creiamo profili commerciali.',
      ],
    },
    {
      title: 'Base giuridica',
      body: [
        "Il trattamento si basa sull'erogazione del servizio educativo e sugli obblighi di legge dell'istituto (registro delle presenze, valutazione, archivio scolastico). Per le scuole statali, anche sull'interesse pubblico dell'istruzione.",
        "In Italia si applicano il Regolamento generale sulla protezione dei dati dell'Unione europea (GDPR) e il Codice in materia di protezione dei dati personali. In Ecuador si applica la Ley Orgánica de Protección de Datos Personales.",
        "I dati sulla salute presenti in una giustificazione sono usati solo per convalidare l'assenza.",
      ],
    },
    {
      title: 'Dati dei minori',
      body: [
        "La maggior parte degli studenti è minorenne. I loro account sono creati dall'istituto e i loro dati sono trattati con tutela rafforzata: solo per finalità educative e visibili solo alle persone che ne hanno bisogno.",
        'I genitori o tutori possono consultare le informazioni dei propri figli ed esercitare i diritti per loro conto.',
      ],
    },
    {
      title: 'Chi può vedere i tuoi dati',
      body: [
        [
          "Dirigenza dell'istituto: i dati del proprio istituto.",
          'Docenti: solo le classi e le materie assegnate.',
          'Genitori o tutori: solo le informazioni dei propri figli.',
          'Studenti: solo le proprie informazioni.',
          'Amministrazione della piattaforma: solo quando serve per assistenza tecnica o sicurezza.',
        ],
        'Ogni istituto è separato dagli altri: nessuno può vedere i dati di un altro istituto.',
        'Per ospitare la piattaforma usiamo questi fornitori, che agiscono come sub-responsabili con gli stessi obblighi di riservatezza: [elenco dei fornitori di hosting e archiviazione].',
      ],
    },
    {
      title: 'Dove sono conservati',
      body: [
        'I dati sono ospitati su server situati in [paese o regione dei server].',
        "Se in qualche caso vengono trasferiti fuori dallo Spazio economico europeo o dall'Ecuador, ciò avviene solo con le garanzie previste dalla legge, come le clausole contrattuali tipo.",
      ],
    },
    {
      title: 'Per quanto tempo li conserviamo',
      body: [
        "Finché l'istituto usa la piattaforma e per il tempo in cui la legge gli impone di conservare l'archivio scolastico.",
        "Se l'istituto lascia il servizio, gli restituiamo i suoi dati e li cancelliamo dai nostri sistemi entro [numero] giorni, salvo obblighi di legge.",
      ],
    },
    {
      title: 'Come proteggiamo i tuoi dati',
      body: [
        [
          'Password cifrate con un algoritmo resistente agli attacchi a forza bruta.',
          'Sessioni di breve durata, rinnovate in modo sicuro e chiuse se si rileva un uso improprio.',
          'Permessi per ruolo: ogni persona vede solo ciò che le compete.',
          'Separazione dei dati tra istituti.',
        ],
        "In caso di violazione dei dati personali, informeremo l'istituto e l'autorità competente nei tempi previsti dalla legge.",
      ],
    },
    {
      title: 'Cookie',
      body: [
        'Usiamo un solo cookie, strettamente necessario per mantenere la sessione aperta in modo sicuro. Non usiamo cookie pubblicitari né di analisi, per questo non chiediamo il consenso.',
      ],
    },
    {
      title: 'I tuoi diritti',
      body: [
        "Puoi chiedere l'accesso ai tuoi dati, la rettifica, la cancellazione, la limitazione o l'opposizione al trattamento e la portabilità, nei termini previsti dalla legge.",
        "Scrivi al tuo istituto o a [email privacy del fornitore]. Rispondiamo nei tempi di legge e, se la richiesta spetta all'istituto, gliela inoltriamo.",
        'Se ritieni che i tuoi diritti non siano rispettati, puoi presentare reclamo al Garante per la protezione dei dati personali (Italia) o alla Superintendencia de Protección de Datos Personales (Ecuador).',
      ],
    },
    {
      title: 'Modifiche a questa informativa',
      body: [
        'Se modifichiamo questa informativa, aggiorneremo la data di questa pagina e avviseremo gli istituti quando la modifica è rilevante.',
      ],
    },
  ],
};

const termsIt: LegalDoc = {
  title: "Termini d'uso",
  updated: UPDATED_IT,
  intro:
    "Queste condizioni regolano l'uso di SP Gestión Escolar da parte del personale, degli studenti e delle famiglie degli istituti che lo adottano. Accedendo le accetti.",
  sections: [
    {
      title: 'Il servizio',
      body: [
        "SP Gestión Escolar, gestito da [ragione sociale del fornitore], permette agli istituti scolastici di gestire presenze, compiti, voti, comportamento e pagella dei propri studenti, con le regole di valutazione dell'Italia o dell'Ecuador.",
        "Il rapporto commerciale è con l'istituto. Tu usi la piattaforma perché il tuo istituto ti ha dato accesso.",
      ],
    },
    {
      title: 'Il tuo account',
      body: [
        [
          "L'account è creato dal tuo istituto ed è personale: non condividere la password con nessuno.",
          'Se sospetti che qualcuno abbia usato il tuo account, cambia la password e avvisa il tuo istituto.',
          "Gli studenti minorenni usano la piattaforma sotto la supervisione dell'istituto e dei genitori o tutori.",
        ],
      ],
    },
    {
      title: 'Uso consentito',
      body: [
        'Non è consentito:',
        [
          'Accedere o tentare di accedere a dati che non ti spettano.',
          'Caricare contenuti illeciti, offensivi o che violino i diritti di altri.',
          'Caricare file con virus o programmi dannosi.',
          'Tentare di violare la sicurezza della piattaforma o sovraccaricarla di proposito.',
          "Usare i dati di studenti o famiglie per scopi estranei all'attività educativa.",
        ],
      ],
    },
    {
      title: 'Voti e registri',
      body: [
        "Voti, presenze e comportamento sono registrati dal personale dell'istituto, che ne è responsabile. La piattaforma calcola medie ed esiti con le regole configurate per ciascun paese.",
        'Se non sei d’accordo con un voto o una registrazione, rivolgiti al tuo istituto.',
      ],
    },
    {
      title: 'File che carichi',
      body: [
        "I compiti e i documenti che carichi restano tuoi. Ci autorizzi a conservarli e a mostrarli alle persone del tuo istituto che devono vederli, solo per erogare il servizio.",
      ],
    },
    {
      title: 'Disponibilità',
      body: [
        'Lavoriamo perché la piattaforma sia disponibile e sicura, ma possono verificarsi interruzioni per manutenzione o cause indipendenti da noi. Le manutenzioni programmate saranno comunicate in anticipo agli istituti.',
      ],
    },
    {
      title: 'Sospensione degli account',
      body: [
        "L'istituto o il fornitore possono sospendere un account che violi questi termini o metta a rischio la sicurezza di altri utenti.",
      ],
    },
    {
      title: 'Responsabilità',
      body: [
        "Nei limiti consentiti dalla legge, il fornitore non risponde di danni derivanti dall'uso improprio della piattaforma o da dati inseriti in modo errato dagli utenti. Nulla in questi termini limita i diritti che la legge riconosce agli utenti e ai consumatori.",
      ],
    },
    {
      title: 'Legge applicabile',
      body: [
        "Questi termini sono regolati dalla legge del paese in cui si trova l'istituto: Italia o Ecuador. Le controversie sono di competenza dei giudici di quel paese.",
      ],
    },
    {
      title: 'Modifiche e contatti',
      body: [
        'Se modifichiamo questi termini, aggiorneremo la data di questa pagina. Per qualsiasi domanda scrivi a [email di contatto del fornitore].',
      ],
    },
  ],
};

export const LEGAL: Record<LegalKind, Record<Lang, LegalDoc>> = {
  privacy: { es: privacyEs, it: privacyIt },
  terms: { es: termsEs, it: termsIt },
};

export const LEGAL_PATH: Record<LegalKind, string> = { privacy: '/privacidad', terms: '/terminos' };
