import express from 'express';
import pkg from 'pg';
import path from 'path';
import { fileURLToPath } from 'url';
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
        const result = await pool.query('SELECT * FROM login WHERE username = $1 AND password = $2', [email, password]);
        if (result.rows.length > 0) {
            //res.status(200).json({ message: 'Login successful' });
            const rex = path.join(__dirname, '../frontend/home-page.ejs');
            pool.query('select * from urls where username=$1', [email])
                .then(result => {
                    res.render(rex, { title: 'Home Page', username: email, urls: result.rows });
                })
                .catch(err => {
                    console.error('Error fetching URLs:', err);
                    res.status(500).json({ message: 'Internal server error' });
                });
        } else {
            res.status(401).json({ message: 'Invalid username or password' });
        }
    } catch (err) {
        console.error('Error during login', err.stack);
        res.status(500).json({ message: 'Internal server error' });
    }
});

app.post('/signup', async (req, res) => {
    const { email, name,age, password } = req.body;
    try {
        const userCheck = await pool.query('SELECT * FROM login WHERE username = $1', [email]);
        if (userCheck.rows.length > 0) {
            return res.status(409).json({ message: 'User already exists with this email' });
        }
        
        const result = await pool.query(
            'INSERT INTO login (username, name, age, password) VALUES ($1, $2, $3, $4) RETURNING *',
            [email, name, age, password]
        );

        // res.status(201).json({
        //     message: 'User created successfully',
        //     user: result.rows[0]
        // });
        const rex= path.join(__dirname, '../frontend/login.ejs');
        res.render(rex, { title: 'Login' });
        //add pop-up message for successful signup 
        //res.status(200).json({ message: 'Signup successful, please login' });    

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
 
    

app.post('/shorten', async (req, res) => {
    try {
        const { originalurl, customurl, username } = req.body;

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


app.post('/create-short-url', (req, res) => {
    const rex = path.join(__dirname, '../frontend/create-short-url.ejs');
    res.render(rex, { title: 'Create Short URL', username: req.body.username });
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
  
    res.redirect('/');
});

app.post('/home', (req, res) => {
    const rex = path.join(__dirname, '../frontend/home-page.ejs');
    const urls= pool.query('select * from urls where username=$1', [req.body.username])
        .then(result => {
            res.render(rex, { title: 'Home Page', username: req.body.username, urls: result.rows });
        })
        .catch(err => {
            console.error('Error fetching URLs:', err);
            res.status(500).json({ message: 'Internal server error' });
        });
}); 

app.post('/update-short-url', async (req, res) => {
    const rex = path.join(__dirname, '../frontend/update-short-url.ejs');
    const username=req.body.username;
    const result = await pool.query('select * from urls where username=$1', [username]);
    res.render(rex, { title: 'Update Short URL', username: username, urls: result.rows });
});

app.post('/update-url', async (req, res) => {
    try {
        const { oldShortUrl, newShortUrl, username } = req.body;
        if (!oldShortUrl || !newShortUrl || !username) {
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

app.post('/delete-url', async (req, res) => {
    const rex = path.join(__dirname, '../frontend/delete_url.ejs');
    try {
        const result = await pool.query('select * from urls where username=$1', [req.body.username]);
        res.render(rex, { title: 'Delete Short URL', username: req.body.username, urls: result.rows });
    } catch (err) {
        console.error('Error fetching URLs:', err);
        res.status(500).json({ message: 'Internal server error' });
    }
});

app.post('/delete-url-action', async (req, res) => {
    try {
        const { oldShortUrl, username } = req.body;
        if (!oldShortUrl || !username) {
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