# When something goes wrong

Keep talking. Say “I will show you this part in pictures” and go on. Nobody minds.

| Problem | Do this |
| --- | --- |
| The internet stops, and the demo is open | Carry on. Once the demo is open it needs no internet. Do not reload |
| The internet stops, and the demo is not open | Use your phone as a hotspot. Or show the [pictures](demo-pictures), in the order of their numbers |
| The staging site is down | Show the pictures. They are the same 14 stops |
| It asks for the password again | User name `tradegrid`, then the site password |
| The Auth0 login ended | The demo does not need it. Open `/demo?stop=1` |
| You closed the demo | Open `/demo?stop=` and the number of your stop, for example `/demo?stop=9` |
| A button or a movement does nothing | Press the right arrow. The next stop is always complete |
| The prices do not load on stop 13 | Say them: free, 11, 28 and 59 US dollars, and custom |
| You pressed the wrong thing | Press the left arrow, or **Start over** |
| Somebody asks for one feature | Press “3 of 14” at the bottom and choose it |
| You have 90 seconds | Press “3 of 14” and choose **Quick pitch** |
| You have 30 seconds | Show stop 1 and say the 30-second pitch |
| Somebody asks for something that is not there | “Not yet.” Then see [LIMITATIONS](LIMITATIONS.md) |

## The demo from your own computer

Prepare this at home, not on stage. In the project folder, once:

```powershell
pnpm install
```

```powershell
pnpm db:migrate
```

Then, when you need it:

```powershell
pnpm dev
```

Open http://localhost:5173/demo?stop=1. There is no password. `pnpm db:migrate` changes only the test database on your computer, never staging. Stop with Ctrl+C.

This was tested on the development machine, **not on your computer**. Try it once before the event. If it does not start, use the pictures.
