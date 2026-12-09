#include <bits/stdc++.h>
using namespace std;
//define
using ll = long long;
using ld = long double;
#define F first
#define S second
#define pb push_back
#define all(x) begin(x), end(x)
#define rall(x) rbegin(x), rend(x)
#define fio freopen("student.in","r",stdin);freopen("student.out","w",stdout)
#define serein ios_base::sync_with_stdio(0); cin.tie(0); cout.tie(0)
#define MT for(int tt=1;tt<=_t;tt++)
#define CP cout<<"Case "<<tt<<": "
template<typename T> void read(vector<T>& v) { for (auto& x : v) cin >> x; }
void yes(bool f) { cout << (f ? "YES" : "NO") << '\n'; }
void Yes(bool f) { cout << (f ? "Yes" : "No") << '\n'; }
//constants
const int M=1e9+7;
const int N=1e6+3;
const ll inf=1e15;

void solve(){
    int n;
    cin>>n;
    vector<vector<array<ll, 3>>>a(n);
    vector<int>co(n);
    read(co);
    int tot = accumulate(all(co),0);
    int id = 1;
    for(int i = 0;i<n;i++){
        a[i] = vector<array<ll,3>>(co[i]);
        for(int j = 0;j<co[i];j++){
            cin>>a[i][j][0];
            a[i][j][2] = id++;
        }
    }
    for(int i = 0;i<n;i++){
        for(int j = 0;j<co[i];j++){
            cin>>a[i][j][1];
        }
    }
    vector<array<ll,3>>v(n);
    for(int i = 0;i<n;i++){
        ll ps = 0, ws = 0;
        for(int j = 0;j<co[i];j++){
            ps+=a[i][j][0]; ws+=a[i][j][1];
        }
        v[i] = {ps,ws, i};
    }
    sort(all(v), [](array<ll, 3>x, array<ll,3>y){
        return x[0]*y[1]<x[1]*y[0];
    });
    ll cur = 0;
    ll ans = 0;
    vector<int>res;
    for(int i = 0;i<n;i++){
        int ci = v[i][2];
        sort(all(a[ci]),[](array<ll,3>x, array<ll,3>y){
            return x[0]*y[1]<x[1]*y[0];
        });
        for(int j = 0;j<co[ci];j++){
            cur+=a[ci][j][0];
            ans+=cur*a[ci][j][1];
            res.pb(a[ci][j][2]);
        }
    }
    cout<<ans<<'\n';
    for(int x:res)cout<<x<<" ";
}

int main() {
    serein;
    // clock_t z = clock();
    int _t = 1;
    //cin>>_t;
    fio;
    MT {
        solve();
    }
    // cerr << "Run Time : " << ((double)(clock() - z) / CLOCKS_PER_SEC);
    return 0;
}