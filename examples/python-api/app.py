from fastapi import FastAPI
app = FastAPI()
notes = []
@app.get('/notes')
def list_notes():
    return notes
