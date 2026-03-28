import express from 'express';
import cors from 'cors';
import bcrypt from 'bcrypt';
import multer from 'multer';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const upload = multer({ dest: path.join(__dirname, 'uploads/') });

const app = express();
app.use(cors());
app.use(express.json());
app.use('/uploads', express.static(path.join(__dirname, 'uploads')));

let users = [];
let shipments = [];
let trips = [];
let complaints = [];

const defaultAdmin = {
  id: 'user-admin-1',
  firstname: 'Administrateur',
  lastname: 'Ecoli',
  email: 'admin@ecoli.com',
  phone: '+213000000000',
  role: 'Administrateur',
  passwordHash: bcrypt.hashSync('admin123', 10),
  status: 'approved',
  documents: {
    nationalId: null,
    drivingLicense: null,
    commerceReg: null,
  },
};
users.push(defaultAdmin);

function generateId(prefix) {
  return `${prefix}-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
}

app.get('/', (req, res) => {
  res.send({ message: 'Ecoli backend is running' });
});

app.post('/auth/signup', upload.fields([
  { name: 'nationalId', maxCount: 1 },
  { name: 'drivingLicense', maxCount: 1 },
  { name: 'commerceReg', maxCount: 1 },
]), async (req, res) => {
  const { firstname, lastname, email, phone, role, password } = req.body;
  if (!firstname || !lastname || !email || !phone || !role || !password) {
    return res.status(400).send({ message: 'Champs requis manquants' });
  }
  if (users.some((item) => item.email === email)) {
    return res.status(409).send({ message: 'Un utilisateur avec cet email existe déjà' });
  }

  const nationalIdFile = req.files?.nationalId?.[0];
  const drivingLicenseFile = req.files?.drivingLicense?.[0];
  const commerceRegFile = req.files?.commerceReg?.[0];

  if (!nationalIdFile) {
    return res.status(400).send({ message: "La carte d'identité est requise" });
  }
  if (role === 'Transporteur' && !drivingLicenseFile) {
    return res.status(400).send({ message: 'Le permis de conduire est requis pour les transporteurs' });
  }
  if (role === 'Expéditeur' && !commerceRegFile) {
    return res.status(400).send({ message: 'Le registre de commerce est requis pour les expéditeurs' });
  }

  const passwordHash = await bcrypt.hash(password, 10);
  const user = {
    id: generateId('user'),
    firstname,
    lastname,
    email,
    phone,
    role,
    passwordHash,
    status: 'pending',
    documents: {
      nationalId: nationalIdFile.filename,
      drivingLicense: drivingLicenseFile?.filename || null,
      commerceReg: commerceRegFile?.filename || null,
    },
  };
  users.push(user);
  res.status(201).send({ message: 'Inscription reçue', user: { ...user, passwordHash: undefined } });
});

app.post('/auth/login', async (req, res) => {
  const { email, password } = req.body;
  if (!email || !password) {
    return res.status(400).send({ message: 'Email et mot de passe requis' });
  }
  const user = users.find((item) => item.email === email);
  if (!user) {
    return res.status(404).send({ message: 'Utilisateur introuvable' });
  }
  const valid = await bcrypt.compare(password, user.passwordHash);
  if (!valid) {
    return res.status(401).send({ message: 'Mot de passe incorrect' });
  }
  if (user.status === 'pending') {
    return res.status(403).send({ message: 'Compte en attente de validation par l’administration' });
  }
  if (user.status === 'rejected') {
    return res.status(403).send({ message: 'Compte rejeté. Contactez l’administration.' });
  }
  res.send({ message: 'Connexion réussie', user: { ...user, passwordHash: undefined } });
});

app.get('/shipments', (req, res) => {
  res.send(shipments);
});

app.post('/shipments', (req, res) => {
  const shipment = {
    id: generateId('shipment'),
    ...req.body,
    status: 'published',
    price: 0,
    trackingCode: generateId('track'),
    createdAt: new Date().toISOString()
  };
  shipments.push(shipment);
  res.status(201).send({ message: 'Annonce créée', shipment });
});

app.get('/shipments/:id', (req, res) => {
  const shipment = shipments.find((item) => item.id === req.params.id);
  if (!shipment) return res.status(404).send({ message: 'Colis introuvable' });
  res.send(shipment);
});

app.get('/trips', (req, res) => {
  res.send(trips);
});

app.get('/trips/:id', (req, res) => {
  const trip = trips.find((item) => item.id === req.params.id);
  if (!trip) return res.status(404).send({ message: 'Trajet introuvable' });
  res.send(trip);
});

app.post('/trips', (req, res) => {
  const trip = {
    id: generateId('trip'),
    ...req.body,
    status: 'planned',
    createdAt: new Date().toISOString()
  };
  trips.push(trip);
  res.status(201).send({ message: 'Trajet publié', trip });
});

app.get('/admin/validations', (req, res) => {
  const pendingUsers = users.filter((item) => item.status === 'pending');
  res.send(pendingUsers);
});

app.post('/admin/validations/:id', (req, res) => {
  const { action } = req.body;
  const user = users.find((item) => item.id === req.params.id);
  if (!user) return res.status(404).send({ message: 'Utilisateur introuvable' });
  user.status = action === 'approve' ? 'approved' : 'rejected';
  res.send({ message: `Utilisateur ${user.status}`, user });
});

app.post('/complaints', (req, res) => {
  const complaint = {
    id: generateId('complaint'),
    ...req.body,
    createdAt: new Date().toISOString()
  };
  complaints.push(complaint);
  res.status(201).send({ message: 'Plainte reçue', complaint });
});

app.get('/tracking/:code', (req, res) => {
  const shipment = shipments.find((item) => item.trackingCode === req.params.code);
  if (!shipment) return res.status(404).send({ message: 'Code de suivi introuvable' });
  res.send({
    trackingCode: shipment.trackingCode,
    status: shipment.status,
    origin: shipment.originAddress,
    destination: shipment.destinationAddress,
    currentLocation: 'Relais local',
    carrier: {
      name: 'Transporteur test',
      phone: '+213 661 234 567'
    }
  });
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log(`Ecoli backend running on http://localhost:${PORT}`);
});
