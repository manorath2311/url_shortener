import express from 'express';
import pkg from 'pg';
import path from 'path';
import { fileURLToPath } from 'url';
import jwt from 'jsonwebtoken';
import bcrypt from 'bcryptjs';
import cookieParser from 'cookie-parser';
const { Pool } = pkg;
const app = express();
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
app.use(express.static(path.join(__dirname, '../frontend')));
import dotenv from 'dotenv';
dotenv.config();
const pool = new Pool({
    user: process.env.DB_USER,
    host: process.env.DB_HOST,
    database: process.env.DB_DATABASE,
    password: process.env.DB_PASSWORD,
    port: parseInt(process.env.DB_PORT, 10)
});  
pool.connect()
    .then(() => console.log("Connected to PostgreSQL"))
    .catch(err => console.error("Connection error", err.stack));

app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(cookieParser());

// JWT Authentication Middleware
const authenticateToken = (req, res, next) => {
    const token = req.cookies.token;
    
    if (!token) {
        return res.redirect('/login');
    }
    
    try {
        const decoded = jwt.verify(token, process.env.JWT_SECRET);
        req.user = decoded;
        next();
    } catch (err) {
        res.clearCookie('token');
        return res.redirect('/login');
    }
};
  
app.get('/', async (req, res) => {
  
    //res.render('landing-page.ejs');
    const rex=path.join(__dirname, '../frontend/landing-page.ejs');
    res.render(rex, { title: 'URL Shortener' });
});

app.listen(3000, () => {
    console.log('Server is running on http://localhost:3000');
});

pool.query(`SELECT table_name FROM information_schema.tables WHERE table_schema = 'public'`)
    .then(result => {
        console.log('Tables:', result.rows);
    })
    .catch(err => {
        console.error('Error executing query', err.stack);
    });


    pool.query(`CREATE TABLE IF NOT EXISTS login (
        id SERIAL PRIMARY KEY,
        username VARCHAR(255) NOT NULL,
        name VARCHAR(255) NOT NULL,
        age INTEGER NOT NULL,
        password VARCHAR(255) NOT NULL
    )`)
    .then(() => {
        console.log('Login table created or already exists');
    })
    .catch(err => { 
        console.error('Error creating table', err.stack);
    });
  
    //pool.query('drop table if exists login  CASCADE'); 
    //pool.query('drop table if exists urls CASCADE');
pool.query(`CREATE TABLE IF NOT EXISTS urls (
    id SERIAL PRIMARY KEY,
    username VARCHAR(255) NOT NULL,
    original_url TEXT NOT NULL,
    short_url TEXT NOT NULL,
    description TEXT,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
)`)  
    .then(() => {
        console.log('URLs table created or already exists');
    })
    .catch(err => {
        console.error('Error creating URLs table', err.stack);
    }); 

    app.get('/login', (req, res) => {
        const rex = path.join(__dirname, '../frontend/login.ejs');
        res.render(rex, { title: 'Login' });
    });
app.get('/signup', (req, res) => { 
    const rex = path.join(__dirname, '../frontend/signup.ejs');
    res.render(rex, { title: 'Sign Up' });
}); 

app.post('/login', async (req, res) => {
    const { email, password } = req.body;
    try {
        const result = await pool.query('SELECT * FROM login WHERE username = $1', [email]);
        
        if (result.rows.length === 0) {
            return res.status(401).json({ message: 'Invalid credentials' });
        }
        
        // Check if password is hashed (starts with $2a$ or $2b$ for bcrypt) or plain-text
        const storedPassword = result.rows[0].password;
        let validPassword = false;
        
        if (storedPassword.startsWith('$2a$') || storedPassword.startsWith('$2b$')) {
            // Password is hashed, use bcrypt compare
            validPassword = await bcrypt.compare(password, storedPassword);
        } else {
            // Password is plain-text (old user), compare directly
            validPassword = (password === storedPassword);
            
            // Optional: Update to hashed password for this user
            if (validPassword) {
                const hashedPassword = await bcrypt.hash(password, 10);
                await pool.query('UPDATE login SET password = $1 WHERE username = $2', [hashedPassword, email]);
            }
        }
        
        if (!validPassword) {
            return res.status(401).json({ message: 'Invalid credentials' });
        }
        
        // Generate JWT token
        const token = jwt.sign(
            { username: email, name: result.rows[0].name },
            process.env.JWT_SECRET,
            { expiresIn: '24h' }
        );
        
        // Set cookie
        res.cookie('token', token, {
            httpOnly: true,
            secure: process.env.NODE_ENV === 'production',
            maxAge: 24 * 60 * 60 * 1000 // 24 hours
        });
        
        const urls = await pool.query('SELECT * FROM urls WHERE username = $1', [email]);
        const rex = path.join(__dirname, '../frontend/home-page.ejs');
        res.render(rex, { title: 'Home Page', username: email, urls: urls.rows });
    } catch (err) {
        console.error('Error during login', err.stack);
        res.status(500).json({ message: 'Internal server error' });
    }
});

app.post('/signup', async (req, res) => {
    const { email, name, age, password } = req.body;
    try {
        const userCheck = await pool.query('SELECT * FROM login WHERE username = $1', [email]);
        if (userCheck.rows.length > 0) {
            return res.status(409).json({ message: 'User already exists with this email' });
        }
        
        // Hash password with bcrypt
        const hashedPassword = await bcrypt.hash(password, 10);
        
        await pool.query(
            'INSERT INTO login (username, name, age, password) VALUES ($1, $2, $3, $4)',
            [email, name, age, hashedPassword]
        );

        const rex = path.join(__dirname, '../frontend/login.ejs');
        res.render(rex, { title: 'Login' });
    } catch (err) {
        console.error('Error during signup', err.stack);
        res.status(500).json({ message: 'Internal server error' });
    }
});
pool.query('select * from login')
    .then(result => {
        console.log('Users:', result.rows);
        console.log('Number of users:', result.rowCount);
    })
    .catch(err => {
        console.error('Error executing query', err.stack);
    }); 
 
    

app.post('/shorten', authenticateToken, async (req, res) => {
    try {
        const { originalurl, customurl } = req.body;
        const username = req.user.username;

        if (!originalurl || !customurl || !username) {
            return res.status(400).send('Missing required fields');
        }


        const existing = await pool.query(
            'SELECT * FROM urls WHERE short_url = $1 AND username = $2',
            [customurl, username]
        );

        if (existing.rows.length > 0) {
            return res.status(409).send('Short URL already exists for this user');
        }


        await pool.query(
            'INSERT INTO urls (original_url, short_url, username) VALUES ($1, $2, $3)',
            [originalurl, customurl, username]
        );

        const urls = await pool.query(
            'SELECT * FROM urls WHERE username = $1',
            [username]
        );
        res.render(path.join(__dirname, '../frontend/home-page.ejs'), {
            title: 'Home Page',
            username: { username },
            urls: urls.rows 
        }); 

    } catch (err) {
        console.error('Error shortening URL', err.stack);
        res.status(500).send('Internal Server Error'); 
    }
});


app.post('/create-short-url', authenticateToken, (req, res) => {
    const rex = path.join(__dirname, '../frontend/create-short-url.ejs');
    res.render(rex, { title: 'Create Short URL', username: req.user.username });
});
 
pool.query('select * from urls')
    .then(result => {
        console.log('URLs:', result.rows);
        console.log('Number of URLs:', result.rowCount);
    })
    .catch(err => {
        console.error('Error executing query', err.stack);
    }); 

app.get('/:shortUrl', async (req, res) => {
    const shortUrl = req.params.shortUrl;
    try {
        const result = await pool.query('SELECT * FROM urls WHERE short_url = $1', [shortUrl]);
        if (result.rows.length > 0) {
            res.redirect(result.rows[0].original_url);
        } else {
            res.status(404).send('Short URL not found');
        }
    } catch (err) {
        console.error('Error fetching short URL', err.stack);
        res.status(500).send('Internal Server Error');
    }
});

app.post('/logout', (req, res) => {
    res.clearCookie('token');
    res.redirect('/');
});

app.post('/home', authenticateToken, (req, res) => {
    const rex = path.join(__dirname, '../frontend/home-page.ejs');
    const username = req.user.username;
    pool.query('select * from urls where username=$1', [username])
        .then(result => {
            res.render(rex, { title: 'Home Page', username: username, urls: result.rows });
        })
        .catch(err => {
            console.error('Error fetching URLs:', err);
            res.status(500).json({ message: 'Internal server error' });
        });
}); 

app.post('/update-short-url', authenticateToken, async (req, res) => {
    const rex = path.join(__dirname, '../frontend/update-short-url.ejs');
    const username = req.user.username;
    const result = await pool.query('select * from urls where username=$1', [username]);
    res.render(rex, { title: 'Update Short URL', username: username, urls: result.rows });
});

app.post('/update-url', authenticateToken, async (req, res) => {
    try {
        const { oldShortUrl, newShortUrl } = req.body;
        const username = req.user.username;
        if (!oldShortUrl || !newShortUrl) {
            return res.status(400).send('Missing required fields');
        }
        const existing = await pool.query(
            'SELECT * FROM urls WHERE short_url = $1 ',
            [newShortUrl]
        );
        if (existing.rows.length > 0) {
            return res.status(409).send('New Short URL already exists');
        }
        await pool.query(
            'UPDATE urls SET short_url = $1 WHERE short_url = $2 AND username = $3',
            [newShortUrl, oldShortUrl, username]
        );
        const urls = await pool.query(
            'SELECT * FROM urls WHERE username = $1',
            [username]
        );
        res.render(path.join(__dirname, '../frontend/update.ejs'), {
            title: 'Update Short URL',
            username: username,
            urls: urls.rows 
        }); 
    } catch (err) {
        console.error('Error updating URL', err.stack);
        res.status(500).send('Internal Server Error');
    }
});

app.post('/delete-url', authenticateToken, async (req, res) => {
    const rex = path.join(__dirname, '../frontend/delete_url.ejs');
    try {
        const username = req.user.username;
        const result = await pool.query('select * from urls where username=$1', [username]);
        res.render(rex, { title: 'Delete Short URL', username: username, urls: result.rows });
    } catch (err) {
        console.error('Error fetching URLs:', err);
        res.status(500).json({ message: 'Internal server error' });
    }
});

app.post('/delete-url-action', authenticateToken, async (req, res) => {
    try {
        const { oldShortUrl } = req.body;
        const username = req.user.username;
        if (!oldShortUrl) {
            return res.status(400).send('Missing required fields');
        }
        await pool.query(
            'DELETE FROM urls WHERE short_url = $1 AND username = $2',
            [oldShortUrl, username]
        );
        const urls = await pool.query(
            'SELECT * FROM urls WHERE username = $1',
            [username] 
        );
        res.render(path.join(__dirname, '../frontend/delete.ejs'), {
            title: 'Delete Short URL',
            username: username,
            urls: urls.rows  
        }); 
    } catch (err) {
        console.error('Error deleting URL', err.stack);
        res.status(500).send('Internal Server Error');
    }
});