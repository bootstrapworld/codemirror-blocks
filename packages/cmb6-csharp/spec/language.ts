// C# as the demo page and the fuzzers of @bootstrapworld/cm6-blocks see it (listed in cm6-blocks/spec/languages.ts)
import type { LanguageEntry } from "../../cm6-blocks/spec/language-entry";
import { csharpParser, csharpTable, csharpEs } from "../src";
import { soak } from "./soak";

export const csharp: LanguageEntry = {
  id: "csharp",
  name: "C#",
  parser: csharpParser,
  table: csharpTable,
  spoken: { es: csharpEs },
  draw: { order: 11, times: 131, plus: 41, chance: 1 / 8 },
  soak,
  sample: `using UnityEngine;

// moves the player and counts coins
public class Player : MonoBehaviour
{
    public float speed = 5f;
    [SerializeField] private int coins = 0;
    private Rigidbody2D body;

    void Start()
    {
        body = GetComponent<Rigidbody2D>();
    }

    void Update()
    {
        float move = Input.GetAxis("Horizontal");
        transform.Translate(Vector3.right * move * speed * Time.deltaTime);
        if (Input.GetKeyDown(KeyCode.Space))
        {
            Jump();
        }
    }

    void Jump()
    {
        body.AddForce(Vector2.up * 300);
    }

    private void OnTriggerEnter2D(Collider2D other)
    {
        if (other.CompareTag("Coin"))
        {
            coins++;
            Debug.Log($"Coins: {coins}");
            Destroy(other.gameObject);
        }
    }
}
`,
  constructs: `using System;
using System.Collections.Generic;
using static System.Math;
using Vec = UnityEngine.Vector3;

namespace School.Demo
{
    /* a tour of the forms */
    public enum State
    {
        Idle,
        Run = 2,
        Jump,
    }

    public interface IShape
    {
        double Area();
        string Name { get; }
    }

    public struct Point
    {
        public int x;
        public Point(int x)
        {
            this.x = x;
        }
    }

    public abstract class Base<T> : MonoBehaviour, IShape where T : class
    {
        public const int Limit = 8;
        private List<List<int>> grid = new List<List<int>>();
        public static event Action<int> Scored;
        public int Score { get; private set; } = 0;
        public string Name => "shape";
        public int Lives
        {
            get { return lives; }
            set => lives = value;
        }

        public Base(int x) : base()
        {
            Score = x;
        }

        #region methods
        public virtual double Area() => 0.0;

        public override string ToString()
        {
            return $"{Name}: {Score:N0}";
        }

        IEnumerator Spawn()
        {
            while (true)
            {
                yield return new WaitForSeconds(2f);
                if (done) yield break;
            }
        }

        async Task Wait(int ms = 100, params int[] rest)
        {
            await Task.Delay(ms);
        }
        #endregion

        void Run(State s, object o, ref int count)
        {
            int[] a = new int[5];
            int[,] board = new int[3, 3];
            var b = new[] { 1, 2, 3 };
            Foo foo = new() { X = 1, Y = 2 };
            int? n = null;
            for (int i = 0; i < a.Length; i++)
            {
                a[i] += board[0, 1] * 2;
            }
            foreach (var item in b)
            {
                if (item == 0) continue;
                else if (item > 5) break;
            }
            do
            {
                --count;
            } while (count > 0);
            switch (s)
            {
                case State.Idle:
                case State.Run:
                    count = 0;
                    break;
                case State.Jump when count > 1:
                    break;
                default:
                    count = -1;
                    break;
            }
            switch (o)
            {
                case Enemy e:
                    e.Die();
                    break;
            }
            var word = count switch
            {
                1 => "one",
                _ => "many",
            };
            try
            {
                Check(out var r, ref count, retry: true);
            }
            catch (ArgumentException e) when (count > 0)
            {
                throw;
            }
            catch
            {
                Debug.LogError("bad");
            }
            finally
            {
                Close();
            }
            using (var reader = new StreamReader(path))
            {
                reader.ReadLine();
            }
            lock (this)
            {
                count += (int)Sqrt(2.0);
            }
            button.onClick.AddListener(() => Load("Menu"));
            list.Sort((p, q) => p.CompareTo(q));
            var evens = list.Where(v => v % 2 == 0).ToList();
            Scored?.Invoke(count);
            var kind = typeof(Rigidbody);
            var zero = default(int);
            word ??= "none";
            bool ok = o is not null && o is Player p && p.alive;
            var shape = o as IShape;
            var sign = count > 0 ? "+" : "-";
            Add(count);
            int Add(int by) { return by + 1; }
        }
    }

    delegate void Handler(int code);
}
`,
  steps: {
    start: [
      "class A {\n    int F(int a) {\n        int b = G(a, 1);\n        if (b > 0) {\n            H(b);\n        }\n        return b;\n    }\n}\nclass K {}",
      "class P {\n    private int x, y;\n    P(int x) {\n        this.x = x;\n    }\n    public int X { get; set; }\n    void M() {\n        switch (x) {\n            case 0:\n                F();\n                break;\n            default:\n                G(1, 2);\n                break;\n        }\n    }\n}\nclass Q {}",
      'using UnityEngine;\n// c\nclass M : MonoBehaviour {\n    void Update() {\n        int[] v = { 1, 2 };\n        foreach (var i in v) {\n            Debug.Log($"{i}");\n        }\n    }\n}',
    ],
    snippets: ["class G {}", "G();", "F(1);", "x", "int a = 1;"],
    words: [
      "(",
      ")",
      " ",
      "\n",
      "x",
      "12",
      "{",
      "}",
      ";",
      ",",
      '"',
      "//c\n",
      "/*c*/",
    ],
  },
  fuzz: {
    comments: { line: "//", open: "/*", close: "*/" },
    openers: [
      "/*",
      '"',
      '$"{',
      '@"',
      "'",
      "(",
      "{",
      "void F(int x) {\n    if (x > 0) {",
    ],
    tokens: [
      "(",
      ")",
      "[",
      "]",
      "{",
      "}",
      "<",
      ">",
      ">>",
      '"',
      "'",
      '$"',
      '@"',
      "/*",
      "*/",
      "//",
      "#",
      ";",
      ",",
      ".",
      "?.",
      "??",
      "=>",
      ":",
      "?",
      "\n",
      "\n    ",
      " ",
      "case ",
      "else ",
      "new ",
      "class A ",
      "get; ",
      "x",
    ],
  },
};
