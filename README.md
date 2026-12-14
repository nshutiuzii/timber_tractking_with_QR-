# TimberTrack – Full-Stack PHP & MySQL Timber Management System (with Authentication)

Configured for InfinityFree hosting with MySQL database `if0_43552829_timberproject`.

## Default Login Credentials
- **Username:** `admin`
- **Password:** `admin123`
*(You can change your password or add new system users in the **Settings** tab once logged in.)*

## Deployment Steps (InfinityFree)
1. **Import Database:** Open phpMyAdmin in your InfinityFree Control Panel, select `if0_43552829_timberproject`, go to the **SQL** tab, and import `database.sql`.
2. **Configure Database Credentials:** Open `api/config.php` and update `$host` (e.g., `sql104.infinityfree.com`), `$username`, and `$password` with your InfinityFree MySQL credentials.
3. **Upload Files:** Upload the contents of `timber-management/` (`index.html`, `api/`, `js/`, and your existing `css/` folder and `js/modules.js`) into your site's `htdocs/` directory.
