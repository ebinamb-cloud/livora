# Livora – Bridal Wear E-Commerce Platform

[![Node.js](https://img.shields.io/badge/Node.js-JavaScript_Runtime-339933?style=flat-square&logo=node.js&logoColor=white)](https://nodejs.org/)
[![Express.js](https://img.shields.io/badge/Express.js-5.x-000000?style=flat-square&logo=express&logoColor=white)](https://expressjs.com/)
[![MongoDB](https://img.shields.io/badge/MongoDB-NoSQL_Database-47A248?style=flat-square&logo=mongodb&logoColor=white)](https://www.mongodb.com/)
[![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-Responsive_Styling-06B6D4?style=flat-square&logo=tailwindcss&logoColor=white)](https://tailwindcss.com/)

**Livora** is a full-stack bridal wear e-commerce platform designed to provide an elegant online shopping experience for bridal collections. Built using Node.js, Express.js, MongoDB, EJS, and Tailwind CSS, Livora offers product customization through color, size, and fabric variants, secure checkout, multiple payment options, digital wallet rewards, order management, and downloadable PDF invoices.

The platform includes a customer storefront and an administrative dashboard for managing products, inventory, orders, promotions, referrals, and sales reports.

---

## 1. Project Overview

Livora is a specialized e-commerce platform developed to simplify the online bridal shopping experience. It combines product discovery, variant customization, secure transactions, and order management in one application.

The application is organized into two main interfaces:

### Customer Features

- **Product Discovery:** Browse bridal collections with category-based navigation, product search, filtering, and sorting.
- **Product Customization:** Select product variants based on color, size, and fabric, with corresponding stock and pricing information.
- **Shopping Experience:** Manage shopping cart items, maintain a wishlist, and apply coupons and promotional offers.
- **Checkout & Payments:** Complete purchases using Cash on Delivery, Razorpay, or the Livora digital wallet.
- **Order Management:** Track orders, request cancellations and returns, and download PDF invoices.
- **Wallet & Referrals:** View wallet transactions, receive eligible rewards, and manage referral activity.

### Admin Features

- **Dashboard & Analytics:** Monitor sales, orders, customers, and product performance.
- **Product & Category Management:** Manage bridal products, variants, categories, and product images.
- **Inventory Management:** Monitor stock levels and update variant quantities.
- **Order Management:** Process orders and review cancellation and return requests.
- **Promotions:** Manage coupons, product offers, category offers, and referral campaigns.
- **Sales Reports:** Generate reports with date-based filtering and PDF/CSV exports.

---

## 2. Features

### User Features

**Authentication & Account Security**

- Email and password registration and login.
- Password hashing using bcrypt.
- Email OTP verification with a 6-digit code and 2-minute expiration.
- Google OAuth 2.0 authentication using Passport.js.
- Forgot password and password reset functionality.
- Session-based authentication and account block-status checks.

**Profile & Address Management**

- View and update customer profile details.
- Upload profile images to Cloudinary.
- Add, edit, and delete multiple delivery addresses.
- Select a default delivery address.

**Product Browsing & Discovery**

- Browse bridal products and categories.
- Search products by keywords.
- Filter products by category, price, and stock availability.
- Sort products by available sorting options.
- View product details and image galleries.
- Select color, size, and fabric variants.

**Shopping Cart & Wishlist**

- Persistent shopping cart.
- Add, update, and remove cart items.
- Validate quantities against available variant stock.
- Add products to a wishlist.
- Move wishlist products to the cart.

**Checkout & Payments**

- Multi-step checkout with address selection and order summary.
- Apply coupon codes and eligible promotional offers.
- Cash on Delivery (COD) payment.
- Razorpay payment gateway integration.
- Livora digital wallet payments.
- Razorpay payment retry and recovery using pending order records.

**Order Management**

- View order history and order details.
- Track order status.
- Request order or item cancellation where eligible.
- Submit return requests for eligible delivered items.
- Download dynamically generated PDF invoices.

**Digital Wallet & Referral Program**

- View wallet balance and transaction history.
- Manage wallet credits and debits.
- Receive eligible refunds and referral rewards.
- Access referral codes and referral activity.

### Admin Features

**Dashboard & Analytics**

- View revenue, order, and customer metrics.
- Monitor sales trends.
- View top-performing products and categories.

**Customer Management**

- View and search registered customers.
- Paginated customer listing.
- Block and unblock customer accounts.

**Category Management**

- Create, view, and edit categories.
- Upload category banners and images.
- Manage category visibility.
- Soft-delete and restore categories.

**Product & Variant Management**

- Create and update bridal products.
- Manage product details, brands, categories, and pricing.
- Configure color, size, and fabric variants.
- Manage variant stock and SKU information.
- Upload product images to Cloudinary.
- Manage product listing and soft deletion.

**Inventory Management**

- View product variant stock.
- Identify low-stock and out-of-stock variants.
- Update inventory quantities.

**Order & Return Management**

- View and search customer orders.
- Update order fulfillment statuses.
- Review cancellation and return requests.
- Approve or reject eligible requests.
- Process applicable stock restoration and wallet refunds.
- Restrict administrators from directly cancelling customer orders.

**Coupon & Offer Management**

- Create and manage percentage-based and fixed-value coupons.
- Configure coupon validity and usage restrictions.
- Manage product-level and category-level promotional offers.
- Activate, deactivate, soft-delete, and restore coupons.

**Referral Management**

- Configure referral campaign rewards.
- Review referral claims.
- Approve or reject eligible referral requests.
- Manage referral campaign records.

**Sales Reports**

- Filter reports by daily, weekly, monthly, yearly, and custom date ranges.
- View sales and revenue summaries.
- Export PDF sales reports.
- Export CSV reports for spreadsheet applications.

---

## 3. Tech Stack

| Layer | Technologies Used | Description |
| :--- | :--- | :--- |
| **Runtime** | Node.js | JavaScript server runtime |
| **Backend** | Express.js | Server framework and routing |
| **Database** | MongoDB, Mongoose | NoSQL database and object data modeling |
| **Frontend** | HTML, JavaScript, EJS | Server-rendered application interface |
| **Styling** | Tailwind CSS | Responsive user interface styling |
| **Authentication** | Passport.js | Authentication and Google OAuth |
| **Password Security** | bcrypt | Password hashing |
| **Validation** | express-validator | Request validation |
| **File Uploads** | Multer | Multipart file handling |
| **Image Storage** | Cloudinary | Cloud-based image storage |
| **Payment Gateway** | Razorpay | Online payment processing |
| **Email Service** | Nodemailer | OTP and email delivery |
| **PDF Generation** | PDFKit | Invoice and report generation |
| **Session Storage** | Connect-Mongo | MongoDB-backed sessions |
| **Process Management** | PM2 | Node.js process management |
| **Reverse Proxy** | Nginx | HTTP routing and reverse proxy |
| **Hosting** | AWS EC2 | Application hosting |
| **SSL** | Certbot / Let's Encrypt | HTTPS certificates |
| **Version Control** | Git and GitHub | Source code management |

---

## 4. Project Structure

```text
livora/
├── .gitignore
├── .prettierignore
├── .prettierrc
├── package.json
├── package-lock.json
├── tailwind.config.js
├── README.md
└── src/
    ├── app.js
    ├── config/
    │   ├── cloudinary.js
    │   └── passport.js
    ├── constants/
    │   └── orderStatus.js
    ├── controllers/
    │   ├── admin/
    │   └── user/
    ├── middleware/
    │   ├── auth/
    │   ├── error/
    │   ├── security/
    │   └── upload/
    ├── models/
    ├── public/
    │   ├── dummy.png
    │   └── js/
    ├── resources/
    │   ├── css/
    │   │   ├── input.css
    │   │   └── output.css
    │   ├── images/
    │   └── uploads/
    ├── routes/
    │   ├── admin/
    │   └── user/
    ├── services/
    │   ├── admin/
    │   └── user/
    ├── utils/
    ├── validations/
    │   ├── admin/
    │   └── user/
    └── views/
        ├── admin/
        ├── errors/
        ├── layouts/
        ├── partials/
        └── user/
```

### Architectural Layers

- **Routes:** Define application endpoints and connect requests to middleware and controllers.
- **Middleware:** Handle authentication, authorization, uploads, caching headers, and error handling.
- **Validations:** Validate and sanitize incoming request data.
- **Controllers:** Handle HTTP requests and responses.
- **Services:** Contain application business logic and external service integrations.
- **Models:** Define MongoDB schemas and database operations.
- **Views:** Contain EJS templates for customer and admin interfaces.

---

## 5. Installation Guide

Follow these steps to set up Livora locally on your machine.

### Prerequisites

- **Node.js:** Compatible with the project requirements.
- **MongoDB:** Local instance running or an accessible MongoDB connection URI.
- **npm:** Node.js package manager.
- **Git:** For cloning the repository.

### Steps

1. **Clone the Repository**

   ```bash
   git clone https://github.com/ebinamb-cloud/livora.git
   cd livora
   ```

2. **Install Dependencies**

   ```bash
   npm install
   ```

3. **Configure Environment Variables**

   Create a `.env` file in the project root and configure the required environment variables. Refer to the Environment Variables section below.

4. **Build Tailwind CSS**

   ```bash
   npm run build:css
   ```

5. **Run the Development Server**

   Start the application with nodemon:

   ```bash
   npm run dev
   ```

   To start the application without nodemon:

   ```bash
   npm start
   ```

6. **Access the Application**

   Open your browser and navigate to:

   ```text
   http://localhost:3000
   ```

---

## 6. Environment Variables

Livora uses environment variables to configure database connectivity, session security, and external services.

Create a file named `.env` in the project root and add the required configuration using your own credentials.

```env
PORT=3000
NODE_ENV=development

MONGODB_URI=mongodb://127.0.0.1:27017/livora

SESSION_SECRET=your_user_session_secret
ADMIN_SESSION_SECRET=your_admin_session_secret

CLOUDINARY_CLOUD_NAME=your_cloudinary_cloud_name
CLOUDINARY_API_KEY=your_cloudinary_api_key
CLOUDINARY_API_SECRET=your_cloudinary_api_secret

EMAIL_HOST=smtp.gmail.com
EMAIL_PORT=587
EMAIL_SECURE=false
EMAIL_USER=your_email_address
EMAIL_PASS=your_email_app_password
EMAIL_FROM=your_sender_email_configuration

GOOGLE_CLIENT_ID=your_google_oauth_client_id
GOOGLE_CLIENT_SECRET=your_google_oauth_client_secret

RAZORPAY_KEY_ID=your_razorpay_key_id
RAZORPAY_KEY_SECRET=your_razorpay_key_secret

GOOGLE_MAPS_API_KEY=your_google_maps_api_key
```

**Important:** These are example placeholders. Check the actual application configuration to determine which variables are required and which are optional. Never commit your real `.env` file or credentials to GitHub.

---

## 7. Deployment

Livora is deployed on an AWS EC2 instance running Ubuntu, using Nginx as a reverse proxy and PM2 for Node.js process management. HTTPS is configured using Certbot and Let's Encrypt.

### Deployment Architecture

```mermaid
graph TD
    Client[Customer Browser] -->|HTTPS :443| Nginx[Nginx Reverse Proxy]
    Nginx -->|HTTP :3000| PM2[PM2 - Fork Mode]
    PM2 --> App[Node.js / Express Application]
    App -->|Database Operations| MongoDB[(MongoDB Database)]
    App -->|Image Storage| Cloudinary[(Cloudinary)]
    App -->|Payment Processing| Razorpay[Razorpay]
    App -->|Email Delivery| Email[Nodemailer / SMTP]
```

### Production Setup

**1. AWS EC2**

Hosts the Livora application on an Ubuntu Linux virtual machine.

**2. Nginx Reverse Proxy**

Handles incoming web traffic and forwards requests to the Node.js application running on port `3000`.

**3. PM2 Process Management**

Runs the Node.js application in fork mode as a background process and manages application restarts.

**4. SSL Encryption with Certbot**

Certbot and Let's Encrypt provide HTTPS certificates and automated certificate renewal.

### Production Application

Live application: [https://livora.ebinamb.in](https://livora.ebinamb.in)

---

## 8. Screenshots

The following screenshots showcase the Livora customer storefront, product details, shopping experience, and administrative dashboard.

### Customer Storefront

| Home Page | Product Details |
| :---: | :---: |
| ![Livora Home Page](https://res.cloudinary.com/maigljye/image/upload/v1796118754/WhatsApp_Image_2026-12-01_at_2.39.03_PM_1_tyctn3.jpg) | ![Product Details](https://res.cloudinary.com/maigljye/image/upload/v1796118755/WhatsApp_Image_2026-12-01_at_3.17.08_PM_1_odiaf4.jpg) |

### Shopping & Administration

| Cart & Checkout | Admin Dashboard |
| :---: | :---: |
| ![Cart and Checkout](https://res.cloudinary.com/maigljye/image/upload/v1796118647/WhatsApp_Image_2026-12-01_at_3.18.03_PM_jewphx.jpg) | ![Admin Dashboard](https://res.cloudinary.com/maigljye/image/upload/v1796118711/WhatsApp_Image_2026-12-01_at_3.18.03_PM_1_nnl8s9.jpg) |

---

## 9. Future Improvements

The following are possible enhancements for future versions of Livora:

- **Advanced Product Recommendations:** Introduce personalized product suggestions based on customer browsing and purchase activity.
- **Enhanced Product Visualization:** Explore interactive product previews to help customers better understand bridal product details.
- **Advanced Analytics:** Expand sales analytics with additional business performance metrics and visual reports.
- **Improved Customer Experience:** Introduce additional shopping and personalization features to make product discovery easier.
- **Additional Payment Options:** Explore support for more payment methods and checkout improvements.

---

## 10. Author

**Developed by:** Ebina MB

- **GitHub:** [@ebinamb-cloud](https://github.com/ebinamb-cloud)
- **Project Repository:** [Livora](https://github.com/ebinamb-cloud/livora)
- **Live Application:** [livora.ebinamb.in](https://livora.ebinamb.in)

---

*Developed as a full-stack bridal wear e-commerce project, combining product customization, online payments, inventory management, and administrative workflows.*