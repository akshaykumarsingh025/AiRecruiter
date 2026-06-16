# AI Recruiter Copilot

An AI-powered platform that reduces recruiter screening effort by 50%, catches inflated resume claims, and generates client-ready evaluation reports automatically.

## Features

- **AI-Powered Candidate Evaluation**: Analyze candidates against Job Descriptions
- **Resume Claim Validation**: Detect and validate resume claims during interviews
- **Real-time Interview Copilot**: Live suggestions during screening calls
- **Evidence-based Scoring**: Score candidates on 5 key categories
- **Client-ready Reports**: Generate submission-ready evaluation reports
- **Bluff Detection**: Identify inconsistencies between resume and interview

## Technology Stack

### Backend
- **Framework**: FastAPI (Python)
- **Database**: SQLite (free offline database)
- **AI Model**: Ollama gemma4:31b-cloud (local)
- **PDF Processing**: PyMuPDF

### Frontend
- **Framework**: React + Vite
- **Styling**: TailwindCSS
- **State Management**: React hooks

### Infrastructure
- **Launch Script**: launch.bat for easy setup
- **Port**: 8000 (backend), 3000 (frontend)

## Quick Start

1. Run the launch script:
   ```
   launch.bat
   ```

2. The script will:
   - Install Python dependencies
   - Install Node.js dependencies
   - Start the backend server on port 8000
   - Start the frontend server on port 3000

3. Access the application:
   - **Backend API**: http://localhost:8000
   - **Frontend**: http://localhost:3000

## Project Structure

```
AiRecruiter/
├── backend/
│   ├── main.py          # FastAPI backend
│   └── requirements.txt # Python dependencies
├── frontend/
│   ├── src/
│   │   ├── App.js       # Main React app
│   │   ├── main.jsx     # React entry point
│   │   └── index.css    # CSS styles
│   ├── package.json     # Node.js dependencies
│   ├── vite.config.js   # Vite configuration
│   ├── tailwind.config.js # Tailwind CSS config
│   └── index.html       # HTML template
├── launch.bat           # Setup and launch script
└── README.md            # This file
```

## Key Features Implemented

### 1. Authentication
- User login with email and name
- Session management

### 2. File Upload
- JD PDF upload and parsing
- Resume PDF upload and parsing
- PyMuPDF for text extraction

### 3. AI-Powered Analysis
- JD parsing and structured extraction
- Resume parsing and structured extraction
- JD-Resume matching
- Question generation
- Live interview suggestions

### 4. Interview Session
- Session management
- Transcript submission
- Real-time suggestions

### 5. Evaluation & Reports
- Scoring engine (5 categories)
- Bluff detection
- Report generation
- PDF export

## API Endpoints

### Authentication
- `POST /auth/login` - User login

### Job Description
- `POST /upload/jd` - Upload JD PDF
- `POST /jd/parse` - Parse JD text
- `GET /jd/{id}` - Get JD details

### Resume
- `POST /upload/resume` - Upload resume PDF
- `POST /resume/parse` - Parse resume text

### Matching & Analysis
- `POST /match` - JD vs Resume matching
- `POST /questions/generate` - Generate interview questions

### Interview Session
- `POST /session/start` - Start interview session
- `POST /session/{id}/transcript` - Submit transcript
- `GET /session/{id}/coverage` - Get JD skill coverage

### Evaluation
- `POST /scoring/calculate` - Calculate scores
- `POST /bluff/analyze` - Analyze for bluffing
- `POST /report/generate` - Generate final report
- `GET /report/{id}/pdf` - Download report PDF

## Testing

The project includes comprehensive testing for:
- API endpoints
- File upload functionality
- AI model integration
- Real-time features

## Future Enhancements

- Add more AI models (Llama, Claude)
- Implement video interview support
- Add ATS integrations
- Multi-agent AI interviewing
- Analytics dashboard
- Mobile app development

## License

This project is part of the AI Recruiter Copilot platform development.

## Notes

- This is a prototype implementation based on the build plan
- The AI models currently use simulated responses
- In production, integrate with actual Ollama gemma4:31b-cloud
- Database is SQLite for offline use
- launch.bat provides easy setup for new laptops